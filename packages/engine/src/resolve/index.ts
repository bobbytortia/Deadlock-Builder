import type { AssumptionId, ScaledValue, UpgradeDelta, ValueRef } from '@dbm/schema';
import { Trace, uniq } from '../trace.ts';
import { NO_WEAPON_SCALE } from '../types.ts';
import type { Owner, Resolved, ResolveCtx } from '../types.ts';

/** The parts of an owner a value resolves against: its props, its upgrades and the tier bought. */
export type ValueOwner = Pick<Owner, 'key' | 'props' | 'upgrades' | 'state'>;

/**
 * Scale types that A16 says are not applied. `weapon_damage` is a category marker with no numeric effect (M54, gate ruling S4);
 * the others have no damage reading. `melee`, `heavy_melee`, `weapon_damage_increase` and `weapon_power` are applied (M54).
 */
const A16_TYPES = new Set([
  'weapon_damage',
  'healing',
  'damage',
  'parry_cd',
]);

/**
 * A6: one upgrade delta on top of a value. `add`: the value adds; a delta scale with `multiply` (raw `Multiply` on the Scale
 * only, ruling S8) multiplies the coefficient of every scale of the same type already there (none there: nothing added); the
 * other delta scales are appended. `multiply` (raw `Multiply` on the entry): the value and every coefficient multiply.
 * Shared with the optimiser's bound so a prop resolves to the same value and scales in both.
 */
export function applyUpgradeDelta(cur: ScaledValue, d: UpgradeDelta): ScaledValue {
  if (d.op === 'add') {
    // ASSUMPTION(A6): numbers add; {Value, Scale} adds Value and appends scales; a Scale with Multiply scales the existing
    // coefficient(s) of its type (the multiply scales of one delta act on the scales before it, then its plain scales append)
    let scales = cur.scales.map((s) => ({ ...s }));
    for (const m of d.scales) if (m.multiply) scales = scales.map((s) => (s.type === m.type ? { ...s, coef: s.coef * m.coef } : s));
    return { base: cur.base + d.value, scales: scales.concat(d.scales.filter((s) => !s.multiply).map((s) => ({ ...s }))) };
  }
  // ASSUMPTION(A6): Multiply multiplies the value and every scale coefficient.
  return { base: cur.base * d.value, scales: cur.scales.map((s) => ({ ...s, coef: s.coef * d.value })) };
}

/** A6: upgrade deltas of tiers 1..state applied in order on top of the base prop. */
export function applyUpgrades(owner: ValueOwner, key: string): ScaledValue & { upgraded: boolean } {
  let upgraded = false;
  const baseProp = owner.props[key];
  let cur: ScaledValue = { base: baseProp ? baseProp.value.base : 0, scales: baseProp ? baseProp.value.scales.map((s) => ({ ...s })) : [] };
  for (let t = 0; t < owner.state && t < owner.upgrades.length; t++) {
    const d = owner.upgrades[t]?.deltas[key];
    if (!d) continue;
    upgraded = true;
    cur = applyUpgradeDelta(cur, d);
  }
  return { base: cur.base, scales: cur.scales, upgraded };
}

/**
 * Resolve a ValueRef against an owner at its current upgrade state, then apply scaling.
 * M1 (spirit), A14 (duration/range/cooldown/charges), A15 (boon scaling), M54 (weapon and melee scales), A16 (not applied),
 * M50 (product of refs).
 */
export function resolveValue(owner: ValueOwner, ref: ValueRef, ctx: ResolveCtx): Resolved {
  if ('product' in ref) {
    // M50: the product of the factors, each resolved as a ref of its own (upgrades, scaling, negate); the trace shows each factor
    const parts = ref.product.map((f) => resolveValue(owner, f, ctx));
    const first = parts[0]!;
    const t = Trace.from(first.trace, first.value);
    for (let i = 1; i < parts.length; i++) {
      const f = parts[i]!;
      // one step per later factor, its own resolution in the label, so the running result stays the product so far
      t.mul(`× ${f.trace.map((s) => s.label).join('; ')} = ${round(f.value)} (product, M50)`, f.value, { sourceKey: owner.key, citation: 'scaling' });
    }
    return {
      value: t.value,
      approximate: parts.some((p) => p.approximate),
      assumptions: uniq(parts.flatMap((p) => p.assumptions)),
      trace: t.steps,
      notes: parts.flatMap((p) => p.notes),
    };
  }
  if ('const' in ref) {
    return {
      value: ref.const,
      approximate: false,
      assumptions: [],
      trace: new Trace(`Constant ${ref.const}`, ref.const, { sourceKey: owner.key }).steps,
      notes: [],
    };
  }
  const key = ref.prop;
  const sv = applyUpgrades(owner, key);
  const t = new Trace(`${owner.key}.${key} (tier ${owner.state})`, sv.base, { sourceKey: owner.key }); // data value, not a formula: no citation
  const assumptions: AssumptionId[] = [];
  const notes: string[] = [];
  let approximate = false;
  if (sv.upgraded) assumptions.push('A6');
  const w = ctx.weapon;

  // M54 (S3, P1): Scaling § Kinetic Carbine. A prop with weapon_power scales is B × burst × (1 + Σcoef / 100) in place of its
  // base (the card adds no base). ASSUMPTION(A159): the wiki card's reading, not the patch-note wording.
  const wp = sv.scales.filter((s) => s.type === 'weapon_power');
  if (wp.length > 0) {
    const sum = wp.reduce((a, s) => a + s.coef, 0);
    const v = w.bullet * w.bulletsPerBurst * (1 + sum / 100);
    t.set(`Weapon power: ${round(w.bullet)} per bullet × ${w.bulletsPerBurst} per burst × (1 + ${round(sum)} / 100), the base not added (M54)`, v, { sourceKey: owner.key, citation: 'scaling', assumption: 'A159' });
    assumptions.push('A159', ...w.bulletAssumptions);
    approximate = true;
  }

  // Additive scales first (they build the pre-multiplier value).
  for (const s of sv.scales) {
    if (s.type === 'melee' || s.type === 'heavy_melee') {
      // M54 (S1): Scaling, Abilities § Melee Damage: value = base + coef × the hero's light (heavy) melee before mitigation
      const light = s.type === 'melee';
      const m = light ? w.lightMelee : w.heavyMelee;
      const add = s.coef * m;
      if (add !== 0) {
        t.add(`${light ? 'Light' : 'Heavy'} melee scaling: ${s.coef} × ${round(m)} ${light ? 'light' : 'heavy'} melee (M54)`, add, { sourceKey: owner.key, citation: 'scaling' });
        const ma = light ? w.lightMeleeAssumptions : w.heavyMeleeAssumptions;
        assumptions.push(...ma);
        if (ma.length > 0) approximate = true;
      }
    } else if (s.type === 'weapon_damage_increase') {
      // M54 (S2, W1): Weapon Damage § Weapon Damage Scaling: value = base + coef × weapon_damage_pct (percent points).
      // ASSUMPTION(A158): no wiki number confirms the reading, so the value is approximate whenever the scale is there.
      const add = s.coef * w.weaponDamagePct;
      if (s.coef !== 0) {
        t.add(`Weapon damage scaling: ${s.coef} × ${round(w.weaponDamagePct)}% weapon damage (M54)`, add, { sourceKey: owner.key, citation: 'weapon_damage', assumption: 'A158' });
        assumptions.push('A158', ...(add !== 0 ? w.weaponDamageAssumptions : []));
        approximate = true;
      }
    } else if (s.type === 'spirit') {
      // M1: spirit_power § Spirit scaling: value = base + SP × coef
      t.add(`Spirit scaling: ${s.coef} × ${round(ctx.sp)} SP`, s.coef * ctx.sp, { sourceKey: owner.key, citation: 'spirit_power' });
    } else if (s.type === 'power_increase') {
      // ASSUMPTION(A15): boon scaling adds coef × boons.
      const add = s.coef * ctx.boons;
      if (add !== 0) {
        t.add(`Boon scaling: ${s.coef} × ${ctx.boons} boons`, add, { sourceKey: owner.key, assumption: 'A15' });
        assumptions.push('A15');
        approximate = true;
      }
    } else if (s.type === 'max_charges') {
      // ASSUMPTION(A14): max_charges adds ability_charges.
      const add = s.coef * ctx.charges;
      if (add !== 0) {
        t.add(`Bonus charges: ${s.coef} × ${ctx.charges}`, add, { sourceKey: owner.key, assumption: 'A14' });
        assumptions.push('A14');
        approximate = true;
      }
    }
  }
  // Multiplicative scales.
  for (const s of sv.scales) {
    if (s.type === 'duration' || s.type === 'range' || s.type === 'radius') {
      // ASSUMPTION(A14): × (1 + stat%/100), stat = ability_duration_pct / ability_range_pct.
      const pct = s.type === 'duration' ? ctx.durationPct : ctx.rangePct;
      if (pct !== 0) {
        t.mul(`${s.type} stat ${pct}%`, 1 + (s.coef * pct) / 100, { sourceKey: owner.key, assumption: 'A14' });
        assumptions.push('A14');
        approximate = true;
      }
    } else if (s.type === 'charge_cooldown') {
      // M53 (S5): the gap between charges is not cut by cooldown reduction (Charges page); the base value is used. Only "faster
      // time between charges" effects cut it (Rapid Recharge's 30%, not modelled, M53).
    } else if (s.type === 'cooldown') {
      // ASSUMPTION(A14): × (1 − ability_cooldown_pct/100).
      if (ctx.cooldownPct !== 0) {
        t.mul(`Cooldown reduction ${ctx.cooldownPct}%`, 1 - (s.coef * ctx.cooldownPct) / 100, { sourceKey: owner.key, assumption: 'A14' });
        assumptions.push('A14');
        approximate = true;
      }
    } else if (A16_TYPES.has(s.type)) {
      // ASSUMPTION(A16): not applied; base value used and the result is approximate.
      t.note(`Scale type "${s.type}" not applied`, { sourceKey: owner.key, assumption: 'A16' });
      notes.push(`Scale type "${s.type}" is not applied (A16)`);
      assumptions.push('A16');
      approximate = true;
    }
  }
  // M1 note (Task 14): `negate` flips the sign of the resolved value, for props the data stores with the opposite sign
  if (ref.negate === true) t.mul('Negated (ValueRef negate)', -1, { sourceKey: owner.key });
  return { value: t.value, approximate, assumptions: uniq(assumptions), trace: t.steps, notes };
}

/**
 * M14: a context condition's threshold. A const reads as is; a prop resolves against its owner at the owner's current tier
 * (upgrades 1..state applied) with zero spirit power, no ability stats and no weapon or melee figures (they depend on which
 * conditions are on); only boon scaling applies. NaN for a prop with no owner. Shared by the engine, the optimiser's
 * "This result assumes…" list and the web's conditions panel, so all three read the same threshold.
 */
export function conditionThreshold(ref: ValueRef, owner: ValueOwner | null, boons: number): number {
  if ('const' in ref) return ref.const;
  if (!owner) return NaN;
  return resolveValue(owner, ref, { sp: 0, boons, durationPct: 0, rangePct: 0, cooldownPct: 0, charges: 0, weapon: NO_WEAPON_SCALE }).value;
}

export function round(n: number, dp = 4): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}
