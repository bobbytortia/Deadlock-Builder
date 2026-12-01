import { BuildInput } from '@dbm/schema';
import type {
  Ability,
  DamageProfile,
  Modifier,
  BuildInputDraft,
  BuildReport,
  BuildWarning,
  ConditionDef,
  Dataset,
  DamageSourceResult,
  Item,
  ResolvedStats,
  StatKey,
  SweepParam,
  ValueRef,
  SweepPoint,
  UnmodelledSource,
} from '@dbm/schema';
import { StatKey as StatKeyEnum } from '@dbm/schema';
import { scopeMatches } from './mitigation.ts';
import type { MitEnv } from './mitigation.ts';
import { applyUpgrades, resolveValue } from './resolve/index.ts';
import { meleeSources } from './sources/melee.ts';
import { profileSources } from './sources/profiles.ts';
import { NON_APPROX, effectivePellets, reloadSeconds, weaponSource } from './sources/weapon.ts';
import { collectActive, resolveStats, unitOf, weaponStats } from './stats.ts';
import type { Gates } from './stats.ts';
import { uniq } from './trace.ts';
import type { EnemyMod, Env, Owner } from './types.ts';
import { abilityWarnings } from './validate.ts';

const MAX_ITEMS = 12;
/** M6: Apollo and Graves have no falloff. */
const NO_FALLOFF: ReadonlySet<string> = new Set(['hero_fencer', 'hero_necro']);
/** M6: these deal 0 beyond max range, which the data can't express. */
const RANGE_LIMITED: ReadonlySet<string> = new Set(['hero_fencer', 'hero_necro', 'hero_bebop', 'hero_drifter']);

function normalise(draft: BuildInputDraft): { input: BuildInput; tooMany: boolean } {
  const items = Array.isArray(draft.items) ? draft.items : [];
  const tooMany = items.length > MAX_ITEMS;
  const input = BuildInput.parse({ ...draft, items: tooMany ? items.slice(0, MAX_ITEMS) : items });
  return { input, tooMany };
}

function emptyStats(): ResolvedStats {
  const out = {} as Record<StatKey, { value: number; unit: ReturnType<typeof unitOf>; trace: [] }>;
  for (const k of StatKeyEnum.options) out[k] = { value: 0, unit: unitOf(k), trace: [] };
  return {
    ...out,
    bulletDamage: { value: 0, unit: 'flat', trace: [] },
    roundsPerSecond: { value: 0, unit: 'per_second', trace: [] },
    clipSize: { value: 0, unit: 'count', trace: [] },
    maxHealth: { value: 0, unit: 'flat', trace: [] },
  } as ResolvedStats;
}

const abilityOwner = (a: Ability, state: number): Owner => ({
  kind: 'ability',
  key: a.key,
  name: a.name,
  props: a.props,
  upgrades: a.upgrades,
  state,
  slot: a.slot,
  modelStatus: a.modelStatus,
  modelNotes: a.modelNotes,
  conditions: a.conditions,
  damage: a.damage,
  modifiers: a.modifiers,
});

const itemOwner = (i: Item): Owner => ({
  kind: 'item',
  key: i.key,
  name: i.name,
  props: i.props,
  upgrades: [],
  state: 0,
  slot: null,
  modelStatus: i.modelStatus,
  modelNotes: i.modelNotes,
  conditions: i.conditions,
  damage: i.damage,
  modifiers: i.modifiers,
});

/**
 * M19: does an `appliesTo` filter match this ability?
 * ultimate = slot 4; not_ultimate = slots 1-3; slot_condition = the slot held by an ability_slot condition;
 * charged = AbilityCharges above 0.
 */
function matchesAbility(
  f: Modifier['appliesTo'],
  o: Owner,
  condValue: (id: string) => { stacks: number },
): boolean {
  if (f === undefined || o.kind !== 'ability' || o.slot === null) return false;
  switch (f.kind) {
    case 'ultimate':
      return o.slot === 4;
    case 'not_ultimate':
      return o.slot < 4; // M19 note (Task 14): slots 1-3
    case 'slot_condition':
      return condValue(f.condition).stacks === o.slot;
    case 'charged': {
      // E19: charges come from the AbilityCharges prop at the current upgrade tier
      const c = resolveValue(o, { prop: 'AbilityCharges' }, { sp: 0, boons: 0, durationPct: 0, rangePct: 0, cooldownPct: 0, charges: 0 });
      return c.value > 0;
    }
  }
}

export function computeBuild(dataset: Dataset, draft: BuildInputDraft): BuildReport {
  const { input, tooMany } = normalise(draft);
  const warnings: BuildWarning[] = [];
  const hero = dataset.heroes.find((h) => h.key === input.heroKey);
  if (!hero) {
    return {
      heroKey: input.heroKey,
      stats: emptyStats(),
      sources: [],
      unmodelled: [],
      summary: { weaponDps: 0, weaponSustainedDps: 0, fullComboDamage: 0, procDps: 0, procSustainedDps: 0 },
      approximate: false,
      warnings: [{ code: 'unknown_hero', message: `Unknown hero "${input.heroKey}".` }],
    };
  }

  // ── validation ──
  if (tooMany) warnings.push({ code: 'too_many_items', message: `More than ${MAX_ITEMS} items; extra items ignored.` });
  const items: Item[] = [];
  const seen = new Set<string>();
  for (const key of input.items) {
    if (seen.has(key)) {
      warnings.push({ code: 'duplicate_item', message: `Item "${key}" listed more than once.` });
      continue;
    }
    seen.add(key);
    const it = dataset.items.find((i) => i.key === key);
    if (!it) warnings.push({ code: 'unknown_item', message: `Unknown item "${key}".` });
    else items.push(it);
  }
  const heroAbilities = hero.abilityKeys.map((k) => dataset.abilities.find((a) => a.key === k));
  warnings.push(...abilityWarnings(dataset, input, heroAbilities));

  const allConds = new Set<string>(dataset.globalConditions.map((c) => c.id));
  for (const a of dataset.abilities) for (const c of a.conditions) allConds.add(c.id);
  for (const i of dataset.items) for (const c of i.conditions) allConds.add(c.id);
  for (const id of Object.keys(input.conditions)) {
    if (!allConds.has(id)) warnings.push({ code: 'unknown_condition', message: `Unknown condition "${id}".` });
  }

  // ── owners ──
  const abilityOwners: Owner[] = [];
  heroAbilities.forEach((a, i) => {
    const state = input.abilities[i];
    if (a && state !== undefined && state !== 'locked') abilityOwners.push(abilityOwner(a, state));
  });
  const itemOwners = items.map(itemOwner);
  const owners = [...abilityOwners, ...itemOwners];

  // ── conditions ──
  const defs = new Map<string, ConditionDef>();
  const defOwner = new Map<string, Owner>();
  for (const c of dataset.globalConditions) defs.set(c.id, c);
  for (const o of owners) for (const c of o.conditions) { defs.set(c.id, c); defOwner.set(c.id, o); }
  const condCtx = { sp: 0, boons: input.boons, durationPct: 0, rangePct: 0, cooldownPct: 0, charges: 0 };
  const condValue = (id: string) => {
    const def = defs.get(id);
    if (!def) return { on: false, stacks: 0, isStacks: false };
    if (def.kind === 'context') {
      // M14: context § on when the input's distance / target health % `op` the threshold. User input is ignored.
      // The threshold resolves with zero spirit power and no ability stats (they depend on which conditions are on).
      const owner = defOwner.get(id);
      const t = 'const' in def.threshold ? def.threshold.const : owner ? resolveValue(owner, def.threshold, condCtx).value : NaN;
      const x = def.source === 'distance' ? input.combat.distanceMeters : input.target.currentHealthPct;
      const on = def.op === 'lt' ? x < t : def.op === 'lte' ? x <= t : def.op === 'gt' ? x > t : x >= t;
      return { on, stacks: on ? 1 : 0, isStacks: false };
    }
    const raw = input.conditions[id];
    if (def.kind === 'ability_slot') {
      // M19: ability_slot § value 1-4 in the conditions record; anything else falls back to the default
      // allowUltimate: false (Echo Shard) refuses 4 the same way
      const ok = typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= (def.allowUltimate === false ? 3 : 4);
      const n = ok ? raw : def.default;
      return { on: true, stacks: n, isStacks: false };
    }
    const isStacks = def.kind === 'stacks';
    let n: number;
    if (raw === undefined) n = def.kind === 'toggle' ? (def.default ? 1 : 0) : def.default;
    else if (typeof raw === 'boolean') n = raw ? 1 : 0;
    else n = raw;
    return { on: n > 0, stacks: n, isStacks };
  };
  const isOn = (cond: string | null): boolean => cond === null || condValue(cond).on;
  /** ability_slot conditions (allowUltimate: false) that were given 4 and fell back to the default: id -> default slot. */
  const refusedSlot = new Map<string, number>();
  for (const [id, raw] of Object.entries(input.conditions)) {
    const def = defs.get(id);
    if (def?.kind === 'ability_slot' && def.allowUltimate === false && raw === 4) refusedSlot.set(id, def.default);
  }
  const fallbackStep = (f: Modifier['appliesTo']) => {
    if (f?.kind !== 'slot_condition' || !refusedSlot.has(f.condition)) return null;
    return { label: `Slot 4 not allowed; using slot ${refusedSlot.get(f.condition)}`, op: 'set' as const, operand: refusedSlot.get(f.condition)!, result: refusedSlot.get(f.condition)!, sourceKey: null, citation: 'items' as const, assumption: null };
  };

  // ── stats ──
  // M20: derived gates. Spirit damage is decided from the presence of an active spirit profile, not its size.
  const gates: Gates = {
    headshots: input.combat.headshotRate > 0,
    spiritDamage: owners.some((o) => o.damage.some((p) => p.damageType === 'spirit' && p.minTier <= o.state && isOn(p.condition))),
  };
  const everyActive = collectActive(owners, (id) => condValue(id), gates);
  // M31: `extraCast` modifiers carry no stat of their own, so they leave the stat pipeline. (M32's resistIgnoreChance
  // modifiers stay in it harmlessly: value 0, read separately below.)
  const extraCasts = everyActive.filter((m) => m.mod.extraCast === true);
  const allActive = everyActive.filter((m) => m.mod.extraCast !== true);
  // M19: modifiers with `appliesTo` leave the build-wide stats and apply per matching ability.
  const active = allActive.filter((m) => m.mod.appliesTo === undefined);
  const filtered = allActive.filter((m) => m.mod.appliesTo !== undefined);
  const res = resolveStats({ dataset, hero, input, items, active });
  const { stats, ctx } = res;

  // enemy-side modifiers, plus the parry amp (M9: multiplicative +25%, scope all)
  const enemyMods: EnemyMod[] = [...res.enemyMods];
  const parryMod: EnemyMod = { stat: 'amp_multiplicative', scope: 'all', value: 25, ownerKey: 'global.target_parried', citation: 'damage_amplification' };
  if (condValue('global.target_parried').on) enemyMods.push(parryMod);

  const mit: MitEnv = {
    distance: input.combat.distanceMeters,
    headshotRate: input.combat.headshotRate,
    heroCritBonusScalePct: hero.base.critDamageBonusPct + stats.crit_bonus_scale_pct.value,
    critReductionPct: input.target.critReductionPct,
    target: {
      bulletResistPct: input.target.bulletResistPct,
      spiritResistPct: input.target.spiritResistPct,
      meleeResistPct: input.target.meleeResistPct,
    },
    enemyMods,
    falloff: NO_FALLOFF.has(hero.key) ? { ...hero.weapon.falloff, startScale: 1, endScale: 1 } : hero.weapon.falloff, // M6
  };
  // M32: Armor Piercer chances combine as independent events
  const ignoreKeep = allActive.reduce((k, m) => {
    const ref = m.mod.resistIgnoreChance;
    return ref === undefined ? k : k * (1 - Math.min(100, Math.max(0, resolveValue(m.owner, ref, ctx).value)) / 100);
  }, 1);
  if (ignoreKeep !== 1) mit.resistIgnoreChancePct = (1 - ignoreKeep) * 100;
  // M35: flat clip rounds that last one magazine (Kinetic Dash): in the shown clip, out of the sustained cycle
  let limitedClipFlat = 0;
  for (const m of active) {
    if (m.mod.magazineLimited === true && m.mod.stat === 'clip_size_flat') limitedClipFlat += resolveValue(m.owner, m.mod.value, ctx).value * m.mult;
  }
  const env: Env = {
    limitedClipFlat,
    input,
    hero,
    stats,
    ctx,
    mit,
    weaponAssumptions: res.weaponAssumptions,
    notApplied: res.notApplied,
    weaponHps: weaponStats(hero, hero.weapon, false, input.boons, res.totalSP, stats).firingRps.value * effectivePellets(hero.weapon),
    rangeLimited: RANGE_LIMITED.has(hero.key),
  };

  // ── sources ──
  const sources: DamageSourceResult[] = [];
  const ws = weaponStats(hero, hero.weapon, false, input.boons, res.totalSP, stats);
  sources.push(weaponSource(env, hero, hero.weapon, false, ws));
  if (hero.altFire) {
    const alt = weaponStats(hero, hero.altFire, true, input.boons, res.totalSP, stats);
    sources.push(weaponSource(env, hero, hero.altFire, true, alt));
  }
  sources.push(...meleeSources(env));
  for (const o of abilityOwners) {
    const mine = filtered.filter((m) => matchesAbility(m.mod.appliesTo, o, condValue));
    // M19 note: exceptUltimate modifiers stay build-wide but the ultimate's own resolution leaves them out
    const dropped = o.slot === 4 ? active.filter((m) => m.mod.exceptUltimate === true) : [];
    if (mine.length === 0 && dropped.length === 0) {
      sources.push(...profileSources(env, o, isOn));
      continue;
    }
    // M19: resolve this ability's stats with its filtered modifiers added (and the excepted ones removed)
    const r2 = resolveStats({ dataset, hero, input, items, active: [...active.filter((m) => !dropped.includes(m)), ...mine] });
    const enemy2: EnemyMod[] = [...r2.enemyMods];
    if (condValue('global.target_parried').on) enemy2.push(parryMod);
    const rows = profileSources({ ...env, stats: r2.stats, ctx: r2.ctx, mit: { ...mit, enemyMods: enemy2 } }, o, isOn);
    for (const m of mine) {
      const step = fallbackStep(m.mod.appliesTo);
      if (step) for (const row of rows) row.trace = [...row.trace, step];
    }
    sources.push(...rows);
  }
  // Negative ability damage (a prop whose upgrade deltas push it below 0, e.g. viscous_telepunch tier 3) is clamped to 0, so it
  // can't flow into the combo, extra casts or the M34 sum as a negative number.
  for (const x of sources) {
    if (x.origin.kind !== 'ability') continue;
    const bad = x.perHit.raw < 0 || x.perHit.afterAmps < 0 || x.perHit.final < 0 || (x.perUse ?? 0) < 0 || (x.perSecond ?? 0) < 0 || (x.sustainedPerSecond ?? 0) < 0;
    if (!bad) continue;
    x.perHit = { raw: Math.max(0, x.perHit.raw), afterAmps: Math.max(0, x.perHit.afterAmps), final: Math.max(0, x.perHit.final) };
    if (x.perUse !== null) x.perUse = Math.max(0, x.perUse);
    if (x.perSecond !== null) x.perSecond = Math.max(0, x.perSecond);
    if (x.sustainedPerSecond !== null) x.sustainedPerSecond = Math.max(0, x.sustainedPerSecond);
    x.approximate = true;
    x.trace = [...x.trace, { label: 'Negative damage clamped to 0', op: 'set', operand: 0, result: 0, sourceKey: x.origin.key, citation: null, assumption: null }];
    warnings.push({ code: 'negative_damage_clamped', message: `${x.label}: damage resolved below 0 and was set to 0.` });
  }
  // M22: the triggering hit for `amountPctOfHit`: weapon bullet, light melee, and the ability hit. An item with an
  // ability_slot condition (or a slot_condition modifier) triggers on that imbued slot's hit; otherwise the first ability hit.
  const baseBullet = hero.weapon.bulletDamage + hero.perBoon.bulletDamage * input.boons; // M3 baseBullet
  const itemEnvFor = (o: Owner): Env => {
    let slotCond: string | null = null;
    for (const m of o.modifiers as Modifier[]) if (m.appliesTo?.kind === 'slot_condition') { slotCond = m.appliesTo.condition; break; }
    if (slotCond === null) slotCond = o.conditions.find((c) => c.kind === 'ability_slot')?.id ?? null;
    const pool = sources.filter((x) => x.origin.kind === 'ability' && (slotCond === null || x.origin.slot === condValue(slotCond!).stacks) && x.perHit.afterAmps > 0);
    const hit = pool[0];
    // M33: the hit that triggers an ability_damage proc with a threshold is the first spirit ability hit that reaches it
    let threshold: number | null = null;
    for (const p of o.damage as DamageProfile[]) {
      if (p.kind === 'on_hit_proc' && p.trigger === 'ability_damage' && p.minTriggerDamage && p.minTier <= o.state && isOn(p.condition)) {
        threshold = resolveValue(o, p.minTriggerDamage, ctx).value;
        break;
      }
    }
    const triggering = threshold === null ? undefined : pool.find((x) => x.damageType === 'spirit' && x.perHit.afterAmps >= threshold!);
    return {
      ...env,
      triggerHit: {
        bullet: sources[0]?.perHit.afterAmps ?? 0,
        melee: sources.find((x) => x.id === 'melee.light')?.perHit.afterAmps ?? null,
        ability: hit?.perHit.afterAmps ?? null,
        baseBullet,
        abilityFinal: (triggering ?? hit)?.perHit.final ?? 0,
      },
    };
  };
  for (const o of itemOwners) sources.push(...profileSources(itemEnvFor(o), o, isOn));

  // M27: an ability_damage proc with a threshold fires once per qualifying ability cast, never per hit
  const procCount = new Map<string, number>();
  for (const o of itemOwners) {
    for (const p of o.damage as DamageProfile[]) {
      if (p.kind !== 'on_hit_proc' || p.trigger !== 'ability_damage' || (!p.minTriggerDamage && p.ultimateOnly !== true)) continue;
      if (p.minTier > o.state || !isOn(p.condition)) continue;
      const row = sources.find((x) => x.id === `${o.key}.${p.id}`);
      if (!row) continue;
      if (!p.minTriggerDamage) {
        // M36 (Lightning Scroll): the proc is the ultimate's. It fires once only if an unlocked slot-4 ability deals damage.
        const ult = sources.some((x) => x.origin.kind === 'ability' && x.origin.slot === 4 && x.perHit.afterAmps > 0);
        const fires = ult ? 1 : 0;
        procCount.set(row.id, fires);
        row.hitsPerUse = fires;
        row.perUse = row.perHit.final * fires;
        row.trace = [...row.trace, { label: ult ? 'An unlocked ultimate deals damage: fires once' : 'No unlocked damaging ultimate: fires 0 times', op: 'set', operand: fires, result: row.perUse, sourceKey: o.key, citation: 'items', assumption: null }];
        continue;
      }
      const threshold = resolveValue(o, p.minTriggerDamage, ctx).value;
      if (p.accumulate !== undefined) {
        // M34: the proc fires once per combo when the SUM of the combo's spirit ability damage on the target (after amps, ability
        // rows only; item rows are not summed) reaches the threshold.
        // ASSUMPTION(A120): the whole combo lands within the window; the per-target cooldown (the proc's cooldown) allows one proc.
        const win = resolveValue(o, p.accumulate.windowSeconds, ctx).value;
        let sum = 0;
        for (const x of sources) {
          if (x.origin.kind !== 'ability' || x.damageType !== 'spirit') continue;
          // perUse is after mitigation; scale it back to after-amps by the row's own afterAmps / final ratio
          sum += x.perHit.final > 0 ? (x.perUse ?? 0) * (x.perHit.afterAmps / x.perHit.final) : x.perHit.afterAmps * (x.hitsPerUse ?? 1);
        }
        const fires = sum >= threshold ? 1 : 0;
        procCount.set(row.id, fires);
        row.hitsPerUse = fires;
        row.perUse = row.perHit.final * fires;
        row.assumptions = uniq([...row.assumptions, 'A120']);
        row.approximate = true;
        row.trace = [...row.trace, { label: `Accumulated spirit ability damage ${Math.round(sum * 1e4) / 1e4} vs threshold ${Math.round(threshold * 1e4) / 1e4} within ${Math.round(win * 1e4) / 1e4} s: ${fires ? 'fires once' : 'does not fire'}`, op: 'set', operand: fires, result: row.perUse, sourceKey: o.key, citation: 'items', assumption: 'A120' }];
        continue;
      }
      // ASSUMPTION(A25): spirit ability hits only; the hit's damage after additive and multiplicative amps (instance amps and
      // negative resist are not separated out); each qualifying ability is one cast; a proc with a cooldown, or an item with a
      // charge-up, fires once per combo
      const qualifying = new Set<string>();
      for (const x of sources) {
        if (x.origin.kind === 'ability' && x.damageType === 'spirit' && x.perHit.afterAmps >= threshold && (p.ultimateOnly !== true || x.origin.slot === 4)) qualifying.add(x.origin.key);
      }
      const limited = p.cooldown !== null || 'AbilityChargeUpTime' in o.props;
      const count = limited ? Math.min(qualifying.size, 1) : qualifying.size;
      procCount.set(row.id, count);
      row.hitsPerUse = count;
      row.perUse = row.perHit.final * count;
      row.assumptions = uniq([...row.assumptions, 'A25']);
      row.approximate = true;
      row.trace = [...row.trace, { label: `Threshold ${Math.round(threshold * 1e4) / 1e4}: ${count} qualifying cast(s)`, op: 'set', operand: count, result: row.perUse, sourceKey: o.key, citation: 'items', assumption: 'A25' }];
    }
  }

  // M27/M34/M36: once the trigger count is known, the rows the proc fires scale by it. 0 firings: every figure 0 with a trace
  // step. A counted trigger (a cast, a combo) is not a firing rate, so those rows keep no perSecond.
  for (const o of itemOwners) {
    for (const p of o.damage as DamageProfile[]) {
      if (p.kind !== 'on_hit_proc' || !p.onTrigger) continue;
      const count = procCount.get(`${o.key}.${p.id}`);
      if (count === undefined) continue;
      for (const id of p.onTrigger) {
        const nr = sources.find((x) => x.id === `${o.key}.${id}`);
        if (!nr) continue;
        nr.perUse = nr.perUse === null ? null : nr.perUse * count;
        nr.perSecond = count === 0 ? 0 : null;
        nr.sustainedPerSecond = nr.sustainedPerSecond === null ? null : nr.sustainedPerSecond * count;
        if (count !== 1) nr.trace = [...nr.trace, { label: count === 0 ? 'Trigger fires 0 times' : `Trigger fires ${count} times`, op: 'set', operand: count, result: nr.perUse ?? 0, sourceKey: o.key, citation: 'items', assumption: null }];
      }
    }
  }

  // ── summary ──
  const w = sources[0];
  const byIdEarly = new Map(sources.map((x) => [x.id, x]));
  let combo = 0;
  // M15: rows reached through an `onTrigger` (a proc's nested profile or a build-up's triggered profile) are never
  // counted on their own: M26 adds a proc's nested rows once per proc; a build-up's triggered damage is not in the combo.
  const viaTrigger = new Set<string>();
  for (const o of itemOwners) {
    for (const p of o.damage as DamageProfile[]) {
      if (p.kind === 'on_hit_proc') for (const id of p.onTrigger ?? []) viaTrigger.add(`${o.key}.${id}`);
      else if (p.kind === 'build_up') viaTrigger.add(`${o.key}.${p.onTrigger}`);
    }
  }
  for (const s of sources) {
    if (s.origin.kind === 'ability') combo += s.perUse ?? 0;
    else if (s.origin.kind === 'item' && s.profileKind === 'on_hit_proc') combo += procCount.has(s.id) ? s.perUse ?? 0 : s.perHit.final;
    // M15: item damage rows (instant, dot, pulse, percent_health) add their perUse once; build-ups add nothing
    else if (s.origin.kind === 'item' && !viaTrigger.has(s.id) && (s.profileKind === 'instant' || s.profileKind === 'dot' || s.profileKind === 'pulse' || s.profileKind === 'percent_health')) combo += s.perUse ?? 0;
  }
  // M26: nested profiles a proc fires join the combo once per proc
  for (const o of itemOwners) {
    for (const p of o.damage as DamageProfile[]) {
      if (p.kind !== 'on_hit_proc' || !p.onTrigger || p.minTier > o.state || !isOn(p.condition)) continue;
      // a counted proc (M27/M34/M36) has already scaled its nested rows by the count
      for (const id of p.onTrigger) combo += byIdEarly.get(`${o.key}.${id}`)?.perUse ?? 0;
    }
  }
  // M31: combo second cast. One more cast of each matching ability; sustained adds the per-use sum ÷ the item's cooldown.
  // ASSUMPTION(A26): a full extra cast of every matching ability, no cast or travel time; Echo Shard's cooldown growth is not modelled.
  for (const m of extraCasts) {
    let extra = 0;
    let matched = 0;
    for (const a of abilityOwners) {
      if (m.mod.appliesTo !== undefined && !matchesAbility(m.mod.appliesTo, a, condValue)) continue;
      matched++;
      for (const x of sources) if (x.origin.kind === 'ability' && x.origin.key === a.key) extra += x.perUse ?? 0;
    }
    const o = m.owner;
    const cdRes = 'AbilityCooldown' in o.props ? resolveValue(o, { prop: 'AbilityCooldown' }, ctx) : null;
    const itemCdPct = !('AbilityChargeUpTime' in o.props) ? stats.item_cooldown_pct.value : 0; // M18
    const cooldown = cdRes && cdRes.value > 0 ? cdRes.value * Math.max(0, 1 - itemCdPct / 100) : null;
    if (matched === 0 || extra === 0) continue; // M7: every matching ability locked or damage-free: no row
    combo += extra;
    sources.push({
      id: `${o.key}.extra_cast`,
      label: `${o.name} — extra cast`,
      origin: { kind: 'item', key: o.key },
      damageType: 'spirit',
      profileKind: 'instant',
      perHit: { raw: extra, afterAmps: extra, final: extra },
      hitsPerUse: 1,
      perUse: extra,
      perSecond: null,
      sustainedPerSecond: cooldown !== null ? extra / cooldown : null,
      durationSeconds: null,
      cooldownSeconds: cooldown,
      extraTargets: null,
      shotsToTrigger: null,
      approximate: true,
      modelStatus: o.modelStatus,
      assumptions: cooldown !== null ? ['A13', 'A26'] : ['A26'],
      trace: [...(fallbackStep(m.mod.appliesTo) ? [fallbackStep(m.mod.appliesTo)!] : []), { label: `One more cast of ${matched} matching abilit${matched === 1 ? 'y' : 'ies'}: Σ perUse`, op: 'set', operand: extra, result: extra, sourceKey: o.key, citation: 'items', assumption: 'A26' }],
    });
  }

  // M15: procDps = sum of perSecond (while firing) and procSustainedDps = sum of sustainedPerSecond (else perSecond) over item
  // bullet/headshot procs and build-ups. A build-up's damage is its onTrigger profile: rate = bullets that hit per second /
  // shotsToTrigger, capped at 1 / duration of the triggered effect. That row is counted through the build-up, never separately.
  const byId = new Map(sources.map((x) => [x.id, x]));
  const weapon = sources[0];
  const hpsFiring = env.weaponHps;
  // bullets per second over the sustained cycle: the sustained/firing DPS ratio scales the firing rate
  const hpsSustained = weapon && weapon.perSecond ? hpsFiring * ((weapon.sustainedPerSecond ?? weapon.perSecond) / weapon.perSecond) : hpsFiring;
  // M37: the weapon's reload cycle (same cycle clip as the M4 sustained figure): seconds of fire + reload
  const cycleClip = env.limitedClipFlat !== 0 ? Math.max(0, Math.floor(ws.clipSize.value - env.limitedClipFlat + 1e-9)) : ws.clipSize.value;
  const fireTime = ws.firingRps.value > 0 ? cycleClip / ws.firingRps.value : 0;
  const cycleSeconds = fireTime + reloadSeconds(hero.weapon, cycleClip, stats.reload_time_pct.value);
  const procIds = new Set<string>();
  const viaBuildUp = new Set<string>();
  for (const o of itemOwners) {
    for (const p of o.damage as DamageProfile[]) {
      if (p.kind === 'build_up') {
        viaBuildUp.add(`${o.key}.${p.onTrigger}`);
        const bu = byId.get(`${o.key}.${p.id}`);
        const trig = byId.get(`${o.key}.${p.onTrigger}`);
        if (!bu || !trig || bu.shotsToTrigger === null || bu.shotsToTrigger <= 0) continue;
        if (p.refreshOnHit === true) {
          // M37: after the first trigger, later shots refresh the effect, so while firing it stays up: the build-up row is the
          // triggered row's own per-second damage. Over the reload cycle it is up for (fire time + its duration) of the cycle, at most all of it.
          const perSec = trig.perSecond ?? 0;
          const dur = trig.durationSeconds ?? 0;
          bu.perSecond = perSec;
          bu.sustainedPerSecond = perSec * (cycleSeconds > 0 ? Math.min(1, (fireTime + dur) / cycleSeconds) : 1);
          bu.trace = [...bu.trace, { label: `Refreshed by later shots: stays up while firing, ${round4(perSec)} per second; sustained × min(1, (${round4(fireTime)} s fire + ${round4(dur)} s effect) / ${round4(cycleSeconds)} s cycle)`, op: 'set', operand: perSec, result: bu.sustainedPerSecond, sourceKey: o.key, citation: 'build_up', assumption: null }];
          bu.approximate = true;
          procIds.add(`${o.key}.${p.id}`);
          continue;
        }
        const rate = (hps: number) => {
          let r = hps / bu.shotsToTrigger!;
          // ASSUMPTION(A24): a triggered effect can't re-trigger while it is active: rate <= 1 / duration
          if (trig.durationSeconds !== null && trig.durationSeconds > 0) r = Math.min(r, 1 / trig.durationSeconds);
          return r;
        };
        bu.perSecond = rate(hpsFiring) * (trig.perUse ?? 0);
        bu.sustainedPerSecond = rate(hpsSustained) * (trig.perUse ?? 0);
        bu.assumptions = uniq([...bu.assumptions, 'A24']);
        bu.approximate = true;
      }
      if (p.kind === 'build_up' || (p.kind === 'on_hit_proc' && (p.trigger === 'bullet' || p.trigger === 'headshot'))) procIds.add(`${o.key}.${p.id}`);
    }
  }
  let procDps = 0;
  let procSustainedDps = 0;
  for (const x of sources) {
    if (x.origin.kind === 'item' && procIds.has(x.id) && !viaBuildUp.has(x.id)) {
      procDps += x.perSecond ?? 0;
      procSustainedDps += x.sustainedPerSecond ?? x.perSecond ?? 0;
    }
  }

  const unmodelled: UnmodelledSource[] = [];
  for (const o of owners) {
    if (o.modelStatus !== 'unmodelled') continue;
    const keys = new Set(Object.keys(o.props));
    for (let t = 0; t < o.state; t++) for (const k of Object.keys(o.upgrades[t]?.deltas ?? {})) keys.add(k);
    const values: UnmodelledSource['values'] = [];
    for (const key of keys) {
      const r = resolveValue(o, { prop: key }, ctx);
      const prop = o.props[key];
      values.push({ key, label: prop?.label ?? null, value: r.value, unit: prop?.unit ?? 'unknown' });
    }
    unmodelled.push({ origin: { kind: o.kind, key: o.key }, name: o.name, notes: o.modelNotes, values });
  }

  // Assumptions propagate: an active modifier's own assumptions / approximate flag reach the rows whose numbers its STAT
  // changes, intersected with its `scope` (damage type) and `appliesTo` (matching abilities only).
  // Cooldown and charge stats change sustained values and cast counts, not perHit or perUse (spec 3.11): their
  // assumptions are listed on the affected rows without setting `approximate`. Defensive and sustain stats touch no row.
  // extraCast modifiers carry their own A26 row.
  const ownerByKey = new Map<string, Owner>(owners.map((o) => [o.key, o]));
  const triggerOf = new Map<string, string>();
  for (const o of itemOwners) for (const p of o.damage as DamageProfile[]) if (p.kind === 'on_hit_proc') triggerOf.set(`${o.key}.${p.id}`, p.trigger);
  const isWeaponRow = (s: DamageSourceResult) => s.origin.kind === 'weapon' || s.origin.kind === 'alt_fire';
  const isMeleeRow = (s: DamageSourceResult) => s.origin.kind === 'melee_light' || s.origin.kind === 'melee_heavy';
  const isBulletProc = (s: DamageSourceResult) => { const t = triggerOf.get(s.id); return t === 'bullet' || t === 'headshot'; };
  const isAbilityOrItem = (s: DamageSourceResult) => s.origin.kind === 'ability' || s.origin.kind === 'item';
  const profileOf = new Map<string, { o: Owner; p: DamageProfile }>();
  for (const o of owners) for (const p of o.damage as DamageProfile[]) profileOf.set(`${o.key}.${p.id}`, { o, p });
  /** Every `{ prop }` the profile reads (nested onTrigger profiles included), skipping its own cooldown. */
  const propsOf = (o: Owner, p: DamageProfile, seen = new Set<string>()): string[] => {
    if (seen.has(p.id)) return [];
    seen.add(p.id);
    const out: string[] = [];
    const walk = (v: unknown): void => {
      if (v === null || typeof v !== 'object') return;
      if (Array.isArray(v)) { v.forEach(walk); return; }
      const rec = v as Record<string, unknown>;
      if (typeof rec.prop === 'string') out.push(rec.prop);
      for (const [k, x] of Object.entries(rec)) if (k !== 'cooldown') walk(x);
    };
    walk(p);
    if (p.kind === 'on_hit_proc') {
      for (const id of p.onTrigger ?? []) { const n = (o.damage as DamageProfile[]).find((d) => d.id === id); if (n) out.push(...propsOf(o, n, seen)); }
    }
    if (p.kind === 'build_up') { const n = (o.damage as DamageProfile[]).find((d) => d.id === p.onTrigger); if (n) out.push(...propsOf(o, n, seen)); }
    return out;
  };
  /** Does a prop the row reads carry one of these scale types at the owner's current tier? */
  const rowScales = (s: DamageSourceResult, ...types: string[]): boolean => {
    const e = profileOf.get(s.id);
    return e !== undefined && propsOf(e.o, e.p).some((k) => applyUpgrades(e.o, k).scales.some((sc) => types.includes(sc.type)));
  };
  /** Is the row's duration lengthened by ability_duration_pct: a duration-scaled prop (A14), or an item's duration (E16/M29)? */
  const rowDuration = (s: DamageSourceResult): boolean => {
    const e = profileOf.get(s.id);
    if (!e) return false;
    const d = 'duration' in e.p ? (e.p as { duration?: ValueRef | null }).duration : undefined;
    if (d === undefined || d === null) return false;
    if (e.o.kind === 'item') return true;
    return 'prop' in d && applyUpgrades(e.o, d.prop).scales.some((sc) => sc.type === 'duration');
  };
  /** Does this stat change the numbers of this row? `taints` = false means list only. */
  const statAffects = (stat: StatKey, s: DamageSourceResult): { hit: boolean; taints: boolean } => {
    const yes = { hit: true, taints: true };
    const no = { hit: false, taints: false };
    switch (stat) {
      case 'weapon_damage_pct': case 'flat_weapon_damage': case 'headshot_flat_damage': case 'fire_rate_pct':
      case 'clip_size_pct': case 'clip_size_flat': case 'bullet_speed_pct': case 'falloff_range_pct':
      case 'crit_bonus_scale_pct': case 'reload_time_pct':
        return isWeaponRow(s) || isBulletProc(s) ? yes : no;
      case 'melee_damage_pct': case 'heavy_melee_damage_pct':
        return isMeleeRow(s) ? yes : no;
      case 'spirit_power': case 'spirit_power_pct': {
        // by the row's actual scaling: a referenced prop with a spirit scale, heavy melee's hero scaling, or the weapon's (A8)
        if (isWeaponRow(s)) { const k = hero.spiritScaling; return k.bulletDamage !== 0 || k.roundsPerSecond !== 0 || k.fireRatePct !== 0 || k.clipSize !== 0 ? yes : no; }
        if (s.origin.kind === 'melee_heavy') return hero.spiritScaling.heavyMelee !== 0 ? yes : no;
        return rowScales(s, 'spirit') ? yes : no;
      }
      case 'ability_duration_pct': return rowDuration(s) ? yes : no;
      case 'ability_range_pct': return rowScales(s, 'range', 'radius') ? yes : no;
      case 'bullet_resist_shred':
        return s.damageType === 'bullet' || s.damageType === 'melee' ? yes : no;
      case 'spirit_resist_shred': case 'spirit_damage_reduction':
        return s.damageType === 'spirit' ? yes : no;
      case 'amp_additive': case 'amp_multiplicative': case 'amp_instance':
        return s.damageType === 'pure' ? no : yes;
      case 'ability_cooldown_pct': case 'item_cooldown_pct': {
        if (s.cooldownSeconds === null || !isAbilityOrItem(s)) return no;
        if ((stat === 'ability_cooldown_pct') !== (s.origin.kind === 'ability')) return no;
        return { hit: true, taints: false };
      }
      case 'ability_charges': {
        const o = isAbilityOrItem(s) ? ownerByKey.get(s.origin.key) : undefined;
        return o && 'AbilityCharges' in o.props ? { hit: true, taints: false } : no;
      }
      default:
        return no; // max_health, resists, lifesteal: not used in outgoing damage
    }
  };
  for (const m of allActive) {
    if (m.mod.assumptions.length === 0 && !m.mod.approximate) continue;
    const modTaints = m.mod.approximate || m.mod.assumptions.some((a) => !NON_APPROX.has(a));
    for (const s of sources) {
      if (!scopeMatches(m.mod.scope, s.damageType)) continue;
      const aff = statAffects(m.mod.stat, s);
      if (!aff.hit) continue;
      if (m.mod.appliesTo !== undefined) {
        const ab = s.origin.kind === 'ability' ? abilityOwners.find((a) => a.key === s.origin.key) : undefined;
        if (!ab || !matchesAbility(m.mod.appliesTo, ab, condValue)) continue;
      }
      s.assumptions = uniq([...s.assumptions, ...m.mod.assumptions]);
      if (aff.taints && modTaints) s.approximate = true;
    }
  }

  const approximate = sources.some((s) => s.approximate || s.modelStatus === 'auto' || s.modelStatus === 'unmodelled') || unmodelled.length > 0;

  return {
    heroKey: hero.key,
    stats,
    sources,
    unmodelled,
    summary: {
      weaponDps: w?.perSecond ?? 0,
      weaponSustainedDps: w?.sustainedPerSecond ?? 0,
      fullComboDamage: combo,
      procDps,
      procSustainedDps,
    },
    approximate,
    warnings,
  };
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

export function sweep(dataset: Dataset, draft: BuildInputDraft, param: SweepParam, values: number[]): SweepPoint[] {
  const base = normalise(draft).input;
  return values.map((x) => {
    const input: BuildInput = (JSON.parse(JSON.stringify(base)) as BuildInput);
    switch (param.kind) {
      case 'boons': input.boons = x; break;
      case 'extraSpiritPower': input.extra.spiritPower = x; break;
      case 'extraWeaponDamagePct': input.extra.weaponDamagePct = x; break;
      case 'distanceMeters': input.combat.distanceMeters = x; break;
      case 'targetBulletResistPct': input.target.bulletResistPct = x; break;
      case 'targetSpiritResistPct': input.target.spiritResistPct = x; break;
      case 'abilityTier': {
        const abilities = input.abilities.slice() as BuildInput['abilities'];
        abilities[param.slot - 1] = x as 0 | 1 | 2 | 3;
        input.abilities = abilities;
        break;
      }
    }
    const report = computeBuild(dataset, input);
    const bySource: Record<string, number> = {};
    for (const s of report.sources) bySource[s.id] = s.perSecond ?? s.perUse ?? 0;
    return { x, summary: report.summary, bySource };
  });
}

