import type {
  AssumptionId,
  CitationId,
  Dataset,
  Hero,
  Item,
  Modifier,
  ResolvedStats,
  StatKey,
  TracedNumber,
  Unit,
  Weapon,
} from '@dbm/schema';
import { StatKey as StatKeyEnum } from '@dbm/schema';
import { resolveValue } from './resolve/index.ts';
import { combineMultiplicative } from './mitigation.ts';
import { Trace, uniq } from './trace.ts';
import { meleeFigure } from './sources/melee.ts';
import type { MeleeStats } from './sources/melee.ts';
import { NO_WEAPON_SCALE } from './types.ts';
import type { ActiveMod, BuildInput, EnemyMod, Owner, ResolveCtx, WeaponScaleInputs } from './types.ts';

/** Stats that describe the enemy side; they come from `target: 'enemy'` modifiers. */
export const ENEMY_STATS: ReadonlySet<StatKey> = new Set<StatKey>([
  'bullet_resist_shred',
  'spirit_resist_shred',
  'amp_additive',
  'amp_multiplicative',
  'amp_instance',
  'spirit_damage_reduction',
  'enemy_weapon_damage_pct',
  'enemy_fire_rate_pct',
]);

const PERCENT_STATS: ReadonlySet<StatKey> = new Set<StatKey>([
  'weapon_damage_pct', 'fire_rate_pct', 'clip_size_pct', 'bullet_speed_pct', 'falloff_range_pct', 'crit_bonus_scale_pct',
  'melee_damage_pct', 'heavy_melee_damage_pct', 'reload_time_pct', 'item_cooldown_pct', 'spirit_power_pct', 'ability_duration_pct', 'ability_range_pct', 'ability_cooldown_pct',
  'bullet_resist_shred', 'spirit_resist_shred', 'amp_additive', 'amp_multiplicative', 'amp_instance',
  'spirit_damage_reduction', 'enemy_weapon_damage_pct', 'enemy_fire_rate_pct', 'max_health_pct', 'bullet_resist', 'spirit_resist', 'melee_resist',
  'bullet_lifesteal_pct', 'spirit_lifesteal_pct',
]);

export function unitOf(stat: StatKey): Unit {
  if (stat === 'ability_charges') return 'count';
  return PERCENT_STATS.has(stat) ? 'percent' : 'flat';
}

function defaultCitation(stat: StatKey): CitationId {
  if (stat.startsWith('spirit_power') || stat.startsWith('ability_')) return 'spirit_power';
  if (stat.includes('shred') || stat.endsWith('resist')) return 'damage_resistance';
  if (stat.startsWith('amp_') || stat === 'spirit_damage_reduction') return 'damage_amplification';
  if (stat.startsWith('max_health') || stat === 'item_cooldown_pct') return 'items';
  return 'weapon_damage';
}

/** M11: the bonus of the last investment step with threshold ≤ spend (cumulative bonus), else 0. */
export function investmentBonus(steps: Dataset['investment']['weapon'], spend: number): number {
  let bonus = 0;
  let best = -1;
  for (const s of steps) if (s.threshold <= spend && s.threshold > best) { best = s.threshold; bonus = s.bonus; }
  return bonus;
}

export interface StatsResult {
  stats: ResolvedStats;
  ctx: ResolveCtx;
  enemyMods: EnemyMod[];
  totalSP: number;
  /** Assumptions behind the weapon-related stats (A1, A8, A10). */
  weaponAssumptions: AssumptionId[];
  /** Unapplied-stat notes (e.g. falloff range %). */
  notApplied: string[];
}

export interface StatsArgs {
  dataset: Dataset;
  hero: Hero;
  input: BuildInput;
  items: Item[];
  active: ActiveMod[];
}

/** Modifier values resolve with no stats (M2's first pass) and, deliberately, no weapon or melee figures (M54: they are built from these values). */
const zeroCtx = (boons: number): ResolveCtx => ({ sp: 0, boons, durationPct: 0, rangePct: 0, cooldownPct: 0, charges: 0, weapon: NO_WEAPON_SCALE });

export function resolveStats(a: StatsArgs): StatsResult {
  const { dataset, hero, input, items, active } = a;
  const boons = input.boons;
  const weaponAssumptions: AssumptionId[] = [];
  const notApplied: string[] = [];
  const selfMods = active.filter((m) => m.mod.target === 'self' && !ENEMY_STATS.has(m.mod.stat));
  const enemyActive = active.filter((m) => m.mod.target === 'enemy' && ENEMY_STATS.has(m.mod.stat));

  // M11: investment per slot (A4: full listed cost of owned items)
  const spend = { weapon: 0, spirit: 0, vitality: 0 };
  for (const it of items) spend[it.slot] += it.cost;
  const invWeapon = investmentBonus(dataset.investment.weapon, spend.weapon);
  const invSpirit = investmentBonus(dataset.investment.spirit, spend.spirit);
  const invVitality = investmentBonus(dataset.investment.vitality, spend.vitality);

  // ── M2: total spirit power ──
  const ctx0 = zeroCtx(boons);
  const spTrace = new Trace('Spirit power per boon', hero.perBoon.spiritPower * boons, { sourceKey: hero.key, citation: 'boon' });
  const pctFactors: Array<{ label: string; pct: number; key: string; cit: CitationId }> = [];
  for (const am of selfMods) {
    if (am.mod.stat === 'spirit_power') {
      const r = resolveValue(am.owner, am.mod.value, ctx0).value * am.mult;
      if (r !== 0) spTrace.add(`${am.owner.name}: flat spirit power`, r, { sourceKey: am.owner.key, citation: 'spirit_power' });
    } else if (am.mod.stat === 'spirit_power_pct') {
      pctFactors.push({
        label: `${am.owner.name}: spirit power %`,
        pct: resolveValue(am.owner, am.mod.value, ctx0).value * am.mult,
        key: am.owner.key,
        cit: 'spirit_power',
      });
    }
  }
  if (invSpirit !== 0) spTrace.add(`Spirit investment (${spend.spirit} spent)`, invSpirit, { citation: 'module_item_investment_table' });
  if (input.extra.spiritPower !== 0) spTrace.add('Extra spirit power (what-if)', input.extra.spiritPower, { citation: 'spirit_power' });
  let spPctCombined = 0;
  for (const f of pctFactors) {
    // M2: percent sources multiply
    spTrace.mul(`${f.label} ${f.pct}%`, 1 + f.pct / 100, { sourceKey: f.key, citation: f.cit });
  }
  if (pctFactors.length > 0) spPctCombined = (pctFactors.reduce((p, f) => p * (1 + f.pct / 100), 1) - 1) * 100;
  const totalSP = spTrace.value;
  const spCtx: ResolveCtx = { ...ctx0, sp: totalSP };

  // ── remaining self stats (phase 2: values may scale with SP) ──
  const sums = new Map<StatKey, Trace>();
  const traceFor = (stat: StatKey): Trace => {
    let t = sums.get(stat);
    if (!t) {
      t = new Trace(`${stat} base`, 0, { citation: defaultCitation(stat) });
      sums.set(stat, t);
    }
    return t;
  };
  for (const am of selfMods) {
    if (am.mod.stat === 'spirit_power' || am.mod.stat === 'spirit_power_pct') continue;
    const r = resolveValue(am.owner, am.mod.value, spCtx).value * am.mult;
    if (r === 0) continue;
    const label = `${am.owner.name}: ${am.mod.stat}${multLabel(am)}`;
    traceFor(am.mod.stat).add(label, r, {
      sourceKey: am.owner.key,
      citation: am.mod.citation ?? defaultCitation(am.mod.stat),
      assumption: am.mod.stat === 'weapon_damage_pct' ? 'A1' : (am.mod.assumptions[0] ?? null),
    });
  }

  // weapon_damage_pct: modifiers + investment + extra (ASSUMPTION(A1): they add)
  const wd = traceFor('weapon_damage_pct');
  let wdContribs = wd.steps.length - 1;
  if (invWeapon !== 0) {
    wd.add(`Weapon investment (${spend.weapon} spent)`, invWeapon, { citation: 'module_item_investment_table', assumption: 'A1' });
    wdContribs++;
  }
  if (input.extra.weaponDamagePct !== 0) {
    wd.add('Extra weapon damage % (what-if)', input.extra.weaponDamagePct, { citation: 'weapon_damage', assumption: 'A1' });
    wdContribs++;
  }
  if (wdContribs >= 2) weaponAssumptions.push('A1');

  // A8: hero spirit scaling
  const ss = hero.spiritScaling;
  const fireRate = traceFor('fire_rate_pct');
  if (input.extra.fireRatePct !== 0) fireRate.add('Extra fire rate % (what-if)', input.extra.fireRatePct, { citation: 'weapon_damage' });
  // ASSUMPTION(A8): when both roundsPerSecond and fireRatePct scaling exist they are the same effect; apply only roundsPerSecond.
  if (ss.fireRatePct !== 0 && ss.roundsPerSecond === 0) {
    fireRate.add(`Hero spirit scaling: ${ss.fireRatePct} × ${round(totalSP)} SP`, ss.fireRatePct * totalSP, { sourceKey: hero.key, assumption: 'A8' });
    weaponAssumptions.push('A8');
  }

  // per-stat bases for health / resist
  const maxHealthFlat = traceFor('max_health');
  const mhPct = traceFor('max_health_pct');
  if (invVitality !== 0) mhPct.add(`Vitality investment (${spend.vitality} spent)`, invVitality, { citation: 'module_item_investment_table' });

  const out = {} as Record<StatKey, TracedNumber>;
  for (const stat of StatKeyEnum.options) {
    if (stat === 'spirit_power') {
      out[stat] = { value: totalSP, unit: 'flat', trace: spTrace.steps };
    } else if (stat === 'spirit_power_pct') {
      out[stat] = {
        value: spPctCombined,
        unit: 'percent',
        trace: new Trace('Combined spirit power % (multiplicative)', spPctCombined, { citation: 'spirit_power' }).steps,
      };
    } else if (ENEMY_STATS.has(stat)) {
      // Informational aggregate of enemy-side modifiers (per-scope handling is in mitigation).
      const t = new Trace(`${stat} (enemy side)`, 0, { citation: defaultCitation(stat) });
      const vals: number[] = [];
      for (const am of enemyActive) {
        if (am.mod.stat !== stat) continue;
        const v = resolveValue(am.owner, am.mod.value, spCtx).value * am.mult;
        vals.push(v);
        t.add(`${am.owner.name}: ${stat}${multLabel(am)}`, v, { sourceKey: am.owner.key, citation: am.mod.citation ?? defaultCitation(stat) });
      }
      if (stat.endsWith('shred')) {
        t.set('Combined multiplicatively', combineMultiplicative(vals.map(Math.abs)), { citation: 'damage_resistance' });
      }
      out[stat] = { value: t.value, unit: unitOf(stat), trace: t.steps };
    } else {
      const t = sums.get(stat) ?? new Trace(`${stat} base`, 0, { citation: defaultCitation(stat) });
      out[stat] = { value: t.value, unit: unitOf(stat), trace: t.steps };
    }
  }

  // defensive stats: hero base + boons + spirit scaling (A8) + items (display only)
  const defensive = (
    stat: 'bullet_resist' | 'spirit_resist',
    base: number,
    perBoon: number,
    scaling: number,
  ): TracedNumber => {
    const t = new Trace(`${hero.name} base ${stat}`, base, { sourceKey: hero.key, citation: 'damage_resistance' });
    const boonPart = perBoon * boons;
    if (boonPart !== 0) t.add('Per-boon gain', boonPart, { sourceKey: hero.key, citation: 'boon' });
    const ssPart = scaling * totalSP;
    if (ssPart !== 0) t.add(`Hero spirit scaling: ${scaling} × ${round(totalSP)} SP`, ssPart, { sourceKey: hero.key, assumption: 'A8' });
    const itemPart = out[stat].value;
    if (itemPart !== 0) {
      // M8: resist sources combine multiplicatively
      const combined = combineMultiplicative([t.value, itemPart]);
      t.set('Combined with item resist (M8)', combined, { citation: 'damage_resistance' });
    }
    return { value: t.value, unit: 'percent', trace: t.steps };
  };
  out.bullet_resist = defensive('bullet_resist', hero.base.bulletResist, hero.perBoon.bulletResist, ss.bulletResist);
  out.spirit_resist = defensive('spirit_resist', hero.base.spiritResist, hero.perBoon.spiritResist, ss.spiritResist);

  // max health: (base + boons + flat) × (1 + pct/100)
  const mh = new Trace('Hero base max health', hero.base.maxHealth, { sourceKey: hero.key, citation: 'boon' });
  if (hero.perBoon.maxHealth * boons !== 0) mh.add('Per-boon health', hero.perBoon.maxHealth * boons, { sourceKey: hero.key, citation: 'boon' });
  if (maxHealthFlat.value !== 0) mh.add('Item flat health', maxHealthFlat.value, { citation: 'items' });
  if (mhPct.value !== 0) mh.mul(`Max health % ${mhPct.value}`, 1 + mhPct.value / 100, { citation: 'items' });

  if (out.falloff_range_pct.value !== 0) {
    notApplied.push('falloff_range_pct is not applied (no formula in mechanics.md)');
  }
  if (out.headshot_flat_damage.value !== 0) {
    notApplied.push('headshot_flat_damage is not applied (no placement rule in mechanics.md)');
  }

  // weapon stats for the primary weapon
  const ws = weaponStats(hero, hero.weapon, false, boons, totalSP, out);
  weaponAssumptions.push(...ws.assumptions);

  // M54: the weapon and melee figures an ability prop's weapon or melee scale reads. They come from the stats above (built
  // from modifier values resolved at zero weapon figures), never from an ability prop, so there is no cycle.
  const ms: MeleeStats = {
    weaponDamagePct: out.weapon_damage_pct.value,
    meleeDamagePct: out.melee_damage_pct.value,
    heavyMeleeDamagePct: out.heavy_melee_damage_pct.value,
    spiritPower: totalSP,
  };
  const light = meleeFigure(hero, 'light', boons, ms);
  const heavy = meleeFigure(hero, 'heavy', boons, ms);
  const a1: AssumptionId[] = weaponAssumptions.includes('A1') ? ['A1'] : [];
  // ASSUMPTION(A160) (M54, controller ruling S18): a heavy melee % from an owner with its own cooldown (Melee Charge: once per
  // the item's cooldown) is applied to every cast of a heavy-melee-scaled ability; the value is marked as an over-count
  const cooldownHeavy = selfMods.some((am) => am.mod.stat === 'heavy_melee_damage_pct' && 'AbilityCooldown' in am.owner.props && resolveValue(am.owner, am.mod.value, spCtx).value * am.mult !== 0);
  const weapon: WeaponScaleInputs = {
    lightMelee: light.trace.value,
    lightMeleeAssumptions: light.changing,
    heavyMelee: heavy.trace.value,
    heavyMeleeAssumptions: cooldownHeavy ? [...heavy.changing, 'A160'] : heavy.changing,
    bullet: ws.bulletBeforeFlat,
    bulletAssumptions: [...a1, ...(hero.spiritScaling.bulletDamage !== 0 && totalSP !== 0 ? (['A8'] as const) : [])], // A8: the spirit part of B
    bulletsPerBurst: hero.weapon.bulletsPerBurst,
    weaponDamagePct: out.weapon_damage_pct.value,
    weaponDamageAssumptions: a1,
  };

  const ctx: ResolveCtx = {
    sp: totalSP,
    boons,
    durationPct: out.ability_duration_pct.value,
    rangePct: out.ability_range_pct.value,
    cooldownPct: out.ability_cooldown_pct.value,
    charges: out.ability_charges.value,
    weapon,
  };

  const enemyMods: EnemyMod[] = enemyActive.map((am) => ({
    stat: am.mod.stat,
    scope: am.mod.scope,
    value: resolveValue(am.owner, am.mod.value, ctx).value * am.mult,
    ownerKey: am.owner.key,
    citation: am.mod.citation,
  }));

  const stats = {
    ...out,
    bulletDamage: ws.bulletDamage,
    roundsPerSecond: ws.roundsPerSecond,
    clipSize: ws.clipSize,
    maxHealth: { value: mh.value, unit: 'flat', trace: mh.steps },
  } as ResolvedStats;

  return { stats, ctx, enemyMods, totalSP, weaponAssumptions: uniq(weaponAssumptions), notApplied };
}

export interface WeaponStats {
  bulletDamage: TracedNumber;
  /** M3 per-bullet damage before flat weapon damage is added (M54's B). */
  bulletBeforeFlat: number;
  roundsPerSecond: TracedNumber;
  /** Rate used for DPS: the max-spin rate for spin-up weapons (M4), else `roundsPerSecond`. */
  firingRps: TracedNumber;
  clipSize: TracedNumber;
  assumptions: AssumptionId[];
}

/** M3 (without amps, falloff, resist, crit), A8, A10. */
export function weaponStats(
  hero: Hero,
  w: Weapon,
  alt: boolean,
  boons: number,
  sp: number,
  stat: Record<StatKey, TracedNumber>,
): WeaponStats {
  const assumptions: AssumptionId[] = [];
  const ss = hero.spiritScaling;

  // M3: baseBullet = weapon.bulletDamage + perBoon.bulletDamage × boons
  const perBoon = alt ? hero.perBoon.bulletDamageAltFire : hero.perBoon.bulletDamage;
  const bd = new Trace(`${hero.name} base bullet damage`, w.bulletDamage, { sourceKey: hero.key, citation: 'weapon_damage' });
  if (perBoon * boons !== 0) bd.add(`Boon scaling: ${perBoon} × ${boons}`, perBoon * boons, { sourceKey: hero.key, citation: 'module_level_tables' });
  if (ss.bulletDamage !== 0 && sp !== 0) {
    bd.add(`Hero spirit scaling: ${ss.bulletDamage} × ${round(sp)} SP`, ss.bulletDamage * sp, { sourceKey: hero.key, assumption: 'A8' }); // ASSUMPTION(A8)
    assumptions.push('A8');
  }
  const wdPct = stat.weapon_damage_pct.value;
  if (wdPct !== 0) bd.mul(`Weapon damage ${round(wdPct)}%`, 1 + wdPct / 100, { citation: 'weapon_damage', assumption: 'A1' });
  const bulletBeforeFlat = bd.value; // M54: B, what a weapon_power scale reads
  const flat = stat.flat_weapon_damage.value;
  if (flat !== 0) bd.add('Flat weapon damage', flat, { citation: 'weapon_damage' }); // M3

  // A10: fire rate % multiplies roundsPerSecond
  const rps = new Trace(`${hero.name} rounds per second`, w.roundsPerSecond, { sourceKey: hero.key, citation: 'weapon_damage' });
  if (ss.roundsPerSecond !== 0 && sp !== 0) {
    rps.add(`Hero spirit scaling: ${ss.roundsPerSecond} × ${round(sp)} SP`, ss.roundsPerSecond * sp, { sourceKey: hero.key, assumption: 'A8' });
    assumptions.push('A8');
  }
  const frp = stat.fire_rate_pct.value;
  if (frp !== 0) {
    rps.mul(`Fire rate ${round(frp)}%`, 1 + frp / 100, { assumption: 'A10' }); // ASSUMPTION(A10)
    assumptions.push('A10');
  }
  if (ss.fireRatePct !== 0 && ss.roundsPerSecond === 0 && sp !== 0) assumptions.push('A8');

  // M4: spin-up weapons fire at the max-spin rate for DPS and sustained DPS.
  let firing = rps;
  if (w.spin) {
    firing = new Trace(`${hero.name} rounds per second at max spin`, w.spin.roundsPerSecondAtMaxSpin, { sourceKey: hero.key, citation: 'weapon_damage' });
    if (ss.roundsPerSecond !== 0 && sp !== 0) firing.add(`Hero spirit scaling: ${ss.roundsPerSecond} × ${round(sp)} SP`, ss.roundsPerSecond * sp, { sourceKey: hero.key, assumption: 'A8' });
    if (frp !== 0) firing.mul(`Fire rate ${round(frp)}%`, 1 + frp / 100, { assumption: 'A10' });
    firing.note('assumes full spin', { sourceKey: hero.key, citation: 'weapon_damage' });
  }

  // A10: clip size % multiplies clipSize and rounds down
  const clip = new Trace(`${hero.name} clip size`, w.clipSize, { sourceKey: hero.key, citation: 'weapon_damage' });
  if (ss.clipSize !== 0 && sp !== 0) {
    clip.add(`Hero spirit scaling: ${ss.clipSize} × ${round(sp)} SP`, ss.clipSize * sp, { sourceKey: hero.key, assumption: 'A8' });
    assumptions.push('A8');
  }
  const cp = stat.clip_size_pct.value;
  if (cp !== 0) {
    clip.mul(`Clip size ${round(cp)}%`, 1 + cp / 100, { assumption: 'A10' });
    assumptions.push('A10');
  }
  const cf = stat.clip_size_flat.value;
  if (cf !== 0) {
    clip.add('Flat clip size', cf, { assumption: 'A10' });
    assumptions.push('A10');
  }
  clip.clamp('Round down', Math.floor(clip.value + 1e-9), { assumption: 'A10' }); // ASSUMPTION(A10): floor

  return {
    bulletDamage: { value: bd.value, unit: 'flat', trace: bd.steps },
    bulletBeforeFlat,
    roundsPerSecond: { value: rps.value, unit: 'per_second', trace: rps.steps },
    firingRps: { value: firing.value, unit: 'per_second', trace: firing.steps },
    clipSize: { value: clip.value, unit: 'count', trace: clip.steps },
    assumptions: uniq(assumptions),
  };
}

/** Derived inputs for `requires` gates (E18). */
export interface Gates {
  /** `combat.headshotRate > 0`. */
  headshots: boolean;
  /** The build has any active spirit-damage source (decided by presence, not magnitude). */
  spiritDamage: boolean;
}

/** Which modifiers are active given gating (tier, condition, derived `requires` gate). */
export function collectActive(
  owners: Owner[],
  condValue: (id: string, owner: Owner) => { on: boolean; stacks: number; isStacks: boolean },
  gates: Gates = { headshots: true, spiritDamage: true },
): ActiveMod[] {
  const out: ActiveMod[] = [];
  for (const o of owners) {
    for (const mod of o.modifiers as Modifier[]) {
      if (mod.minTier > o.state) continue;
      // M20: requires: headshots / spirit_damage
      if (mod.requires === 'headshots' && !gates.headshots) continue;
      if (mod.requires === 'spirit_damage' && !gates.spiritDamage) continue;
      let mult = 1;
      if (mod.condition !== null) {
        const c = condValue(mod.condition, o);
        if (!c.on) continue;
        if (c.isStacks) mult = c.stacks;
      }
      out.push({ mod, owner: o, mult });
    }
  }
  return out;
}

/** The trace label for what a modifier's value was multiplied by: stacks (M21), and for a timed condition the share of time it is up (M57). */
function multLabel(am: ActiveMod): string {
  if (am.share === undefined) return am.mult !== 1 ? ` × ${am.mult} stacks` : '';
  const stacks = am.stacks !== undefined && am.stacks !== 1 ? ` × ${am.stacks} stacks` : '';
  return `${stacks} × ${round(am.share)} of the time up (M57)`;
}

function round(n: number, dp = 4): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}
