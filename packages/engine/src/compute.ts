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
  Hero,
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
import { applyUpgrades, conditionThreshold, resolveValue } from './resolve/index.ts';
import { meleeSources } from './sources/melee.ts';
import { profileSources } from './sources/profiles.ts';
import { NON_APPROX, effectivePellets, reloadSeconds, weaponSource } from './sources/weapon.ts';
import { collectActive, resolveStats, unitOf, weaponStats } from './stats.ts';
import type { Gates, StatsResult } from './stats.ts';
import { isBulletTriggered } from './delivery.ts';
import { uniq } from './trace.ts';
import { NO_WEAPON_SCALE } from './types.ts';
import type { ActiveMod, EnemyMod, Env, Owner } from './types.ts';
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
  ...(a.chargesStack === false ? { chargesStack: false as const } : {}),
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

/** The conditions an owner's rows read: each row's own gate and its M51 percent bonuses' gates (the row cache keys on them). */
function rowCondIds(o: Owner): string[] {
  const ids = new Set<string>();
  for (const p of o.damage as DamageProfile[]) {
    if (p.condition !== null) ids.add(p.condition);
    for (const m of p.multipliers ?? []) if (m.condition !== null) ids.add(m.condition);
  }
  return [...ids];
}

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
      // E19: charges come from the AbilityCharges prop at the current upgrade tier (no stats, M54: no weapon or melee figures;
      // the filter decides which modifiers make the stats, so it cannot read them)
      const c = resolveValue(o, { prop: 'AbilityCharges' }, { sp: 0, boons: 0, durationPct: 0, rangePct: 0, cooldownPct: 0, charges: 0, weapon: NO_WEAPON_SCALE });
      return c.value > 0;
    }
  }
}

export function computeBuild(dataset: Dataset, draft: BuildInputDraft): BuildReport {
  return computeCore(dataset, draft, {}).report;
}

/** How a source row counts in a fight window (M38). Rows with no entry are cast rows (ability, item active, extra cast). */
export type FightRole =
  | { kind: 'skip' }
  | { kind: 'rate'; magazineLimited: boolean }
  | {
      /**
       * M59: a build-up with a per-target cooldown: discrete triggers, the first when the meter fills (`shots` hits at `hps` per
       * firing second), each later one no sooner than `cooldown` seconds (and the triggered effect's `duration`, A24) after the
       * previous and a full refill. Each trigger deals `perFire` (the triggered row's per-use damage).
       */
      kind: 'trigger';
      shots: number;
      hps: number;
      cooldown: number;
      duration: number | null;
      perFire: number;
    }
  | {
      kind: 'proc';
      /** Ability keys whose casts trigger the proc. */
      keys: string[];
      /** `cast`: one fire per qualifying cast; `combo`: one per combo (the slowest qualifying ability's casts). */
      mode: 'cast' | 'combo';
      /** Minimum seconds between fires (the proc's cooldown or charge-up); Infinity = once; null = none. */
      period: number | null;
      /** Damage of one fire, nested profiles excluded. */
      perFire: number;
      nested: Array<{ id: string; perFire: number }>;
    };

export interface RampInfo {
  id: string;
  /** Stack cap of the ramp, at most the condition's `max`. */
  cap: number;
  perSecond?: number;
  secondsToMax?: number;
  /** M60: stacks per second of FIRING (hits per second × (perHit + headshotBonus × headshot rate)); the fight averages it over firing time. */
  perFiringSecond?: number;
  /** The build's conditions record gives this id a value: it wins over the ramp. */
  explicit: boolean;
}

export interface FightMeta {
  weapon: { firstFireSeconds: number; cycleFireSeconds: number; firstReloadSeconds: number; reloadSeconds: number } | null;
  roles: Map<string, FightRole>;
  ramps: RampInfo[];
  /** M42: source ids of zone profiles (`dot` / `pulse` with `zone: true`). */
  zoneRows: Set<string>;
  /** M42: zone toggles that are on, with the key of the ability or item that owns them (null: a global condition). */
  zoneConds: Array<{ id: string; ownerKey: string | null }>;
  /** M42: `combat.groundStaySeconds`. */
  groundStaySeconds: number;
  /** M49: source ids of channel rows (the hero cannot shoot while they run), with the lock length per cast in seconds. */
  channels: Map<string, number>;
  /** M49: each extra-cast row (M31) by source id: its per-use damage by the ability it repeats (the shares sum to its perUse). */
  extraCastShares: Map<string, Map<string, number>>;
  /** M53: the charges of each time-charged ability (by ability key): count with bonus charges, and the gap between casts. */
  charges: Map<string, Charges>;
  /**
   * M57: each timed condition that is on (an unlocked ability's `lasts`): its window and cast rhythm, for the fight's windows.
   * Empty in a fight's own re-evaluation (`CoreOpts.timedShares` given: the shares are the fight's).
   */
  timed: TimedInfo[];
  /** M59: build-ups with a per-target cooldown (source id), with what the fight needs to space their triggers. */
  buildUps: Map<string, { shots: number; hps: number; cooldown: number; duration: number | null; perFire: number }>;
  /** M57 / M58: ability-owned bullet-triggered rows gated by a timed condition: source id -> condition id. */
  timedRows: Map<string, string>;
}

/** M57: a timed condition's window length and the cast rhythm of its ability, at the build's stats. */
export interface TimedInfo {
  id: string;
  ownerKey: string;
  /** `lasts` resolved with the build's stats (a duration scale reads ability duration %). */
  lasts: number;
  /** The ability's resolved cooldown; null: none (one cast at t = 0, share 1 outside a fight). */
  cooldown: number | null;
  /** M53: the ability's charges (the fight's cast times read them). */
  charges: Charges | null;
  /** The steady share: min(1, lasts ÷ cooldown), 1 with no cooldown. */
  steady: number;
}

/** M53: an ability's charges. `count` may be fractional (a bound's ceiling); only its whole charges count. */
export interface Charges {
  count: number;
  gapSeconds: number;
}

/** M53: the whole charges of a count (at least 1: an uncharged ability casts once). */
export const wholeCharges = (count: number | undefined): number => (count === undefined ? 1 : Math.max(1, Math.floor(count + 1e-9)));

/** Is the prop on the owner, at its base or as an upgrade delta of any tier? */
const hasPropAnywhere = (o: Owner, key: string): boolean => key in o.props || o.upgrades.some((u) => key in u.deltas);

/**
 * M53 (gate rulings S5, S6): the charges of an ability at its tier, or null when it does not use time charges.
 * N0 = AbilityCharges with the upgrades of its tier (A6) and no stat scaling; N = N0 + ability_charges when N0 ≥ 1 (with or
 * without a max_charges scale on the prop: the scale is not read here, so nothing is counted twice), else not charged.
 * Event-charged abilities (AbilityCooldown ≤ 0, or an AbilityChargesConditionally prop) are not charged here.
 * An ability curated `chargesStack: false` (S17) is not charged here either (its `appliesTo: charged` modifiers still apply, M19).
 * The gap is AbilityCooldownBetweenCharge (0 if absent), not cut by cooldown reduction (the charge_cooldown scale is not applied).
 */
function chargesOf(o: Owner, ctx: Env['ctx']): Charges | null {
  if (o.kind !== 'ability' || !hasPropAnywhere(o, 'AbilityCharges')) return null;
  if (o.chargesStack === false) return null; // S17: the charges do not stack on one target: one cast per cooldown
  if (hasPropAnywhere(o, 'AbilityChargesConditionally')) return null; // S6: charges from events
  if (!(applyUpgrades(o, 'AbilityCooldown').base > 0)) return null; // S6: no time recharge
  const n0 = applyUpgrades(o, 'AbilityCharges').base;
  if (!(n0 >= 1)) return null;
  const gap = hasPropAnywhere(o, 'AbilityCooldownBetweenCharge') ? resolveValue(o, { prop: 'AbilityCooldownBetweenCharge' }, ctx).value : 0;
  return { count: n0 + ctx.charges, gapSeconds: Math.max(0, gap) };
}

export interface CoreResult {
  report: BuildReport;
  meta: FightMeta;
  /** The build's own enemy-side mods: no parry amp, none from `input.targetMods`. */
  ownEnemyMods?: EnemyMod[];
  /**
   * M41: an owned item's `AbilityDuration` and `AbilityCooldown` at the build's stats (cooldown after M18), for the uptime of
   * its enemy-output debuffs. Null when the build does not own the item or the item lacks either prop (A127: always on).
   */
  itemTiming?: (itemKey: string) => { durationS: number; cooldownS: number } | null;
}

/** Everything `computeTierVariants` resolves once for an item set. */
export interface Shared {
  input: BuildInput;
  hero: Hero;
  items: Item[];
  heroAbilities: Array<Ability | undefined>;
  /** too_many_items and the item warnings (they come before the ability warnings). */
  headWarnings: BuildWarning[];
  /** unknown_condition warnings (they come after the ability warnings). */
  condWarnings: BuildWarning[];
  itemOwners: Owner[];
  statsCache: Map<string, { id: number; res: StatsResult }>;
  /** Source rows by their inputs. Rows are shallow-copied out (the later stages reassign fields, never mutate in place). */
  rowCache: Map<string, DamageSourceResult[]>;
  r2Cache: Map<string, StatsResult>;
  /** Scale types of the props a row reads, by owner, tier and row (a function of the data only). */
  scaleCache: Map<string, Set<string>>;
  itemProfiles: Map<string, { o: Owner; p: DamageProfile }>;
  /** The condition ids each item's damage profiles read. */
  condIds: Map<Owner, string[]>;
}

export interface CoreOpts {
  /** Stack counts that replace the default of a `stacks` condition (the fight's time-averaged ramp). */
  stackOverrides?: ReadonlyMap<string, number>;
  /** Item-dependent work done once; `abilities` then replaces the input's ability tiers. */
  shared?: Shared;
  abilities?: BuildInput['abilities'];
  /**
   * M57: the share of time each timed condition is up, by condition id, replacing the steady share (the fight's own:
   * covered seconds of the merged windows ÷ the window). Given, a bullet-triggered row gated by a timed condition is not weighted
   * here: the fight counts the firing seconds inside the windows.
   */
  timedShares?: ReadonlyMap<string, number>;
}

/** Resolves the item-dependent part of `computeBuild` once. Returns null for an unknown hero (use `computeBuild`). */
export function makeShared(dataset: Dataset, draft: BuildInputDraft): Shared | null {
  const { input, tooMany } = normalise(draft);
  const hero = dataset.heroes.find((h) => h.key === input.heroKey);
  if (!hero) return null;
  const headWarnings: BuildWarning[] = [];
  if (tooMany) headWarnings.push({ code: 'too_many_items', message: `More than ${MAX_ITEMS} items; extra items ignored.` });
  const { items, warnings: itemWarnings } = resolveItems(dataset, input);
  headWarnings.push(...itemWarnings);
  const itemOwners = items.map(itemOwner);
  return {
    input,
    hero,
    items,
    heroAbilities: hero.abilityKeys.map((k) => dataset.abilities.find((a) => a.key === k)),
    headWarnings,
    condWarnings: conditionWarnings(dataset, input),
    itemOwners,
    statsCache: new Map(),
    rowCache: new Map(),
    r2Cache: new Map(),
    scaleCache: new Map(),
    condIds: new Map(itemOwners.map((o) => [o, rowCondIds(o)] as const)),
    itemProfiles: new Map(itemOwners.flatMap((o) => (o.damage as DamageProfile[]).map((p) => [`${o.key}.${p.id}`, { o, p }] as const))),
  };
}

function resolveItems(dataset: Dataset, input: BuildInput): { items: Item[]; warnings: BuildWarning[] } {
  const warnings: BuildWarning[] = [];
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
  return { items, warnings };
}

function conditionWarnings(dataset: Dataset, input: BuildInput): BuildWarning[] {
  const warnings: BuildWarning[] = [];
  const allConds = new Set<string>(dataset.globalConditions.map((c) => c.id));
  for (const a of dataset.abilities) for (const c of a.conditions) allConds.add(c.id);
  for (const i of dataset.items) for (const c of i.conditions) allConds.add(c.id);
  for (const id of Object.keys(input.conditions)) {
    if (!allConds.has(id)) warnings.push({ code: 'unknown_condition', message: `Unknown condition "${id}".` });
  }
  return warnings;
}

export function computeCore(dataset: Dataset, draft: BuildInputDraft, opts: CoreOpts): CoreResult {
  const sh = opts.shared;
  const meta: FightMeta = { weapon: null, roles: new Map(), ramps: [], zoneRows: new Set(), zoneConds: [], groundStaySeconds: 0, channels: new Map(), extraCastShares: new Map(), charges: new Map(), timed: [], timedRows: new Map(), buildUps: new Map() };
  let input: BuildInput;
  let tooMany = false;
  if (sh) input = { ...sh.input, abilities: opts.abilities ?? sh.input.abilities };
  else ({ input, tooMany } = normalise(draft));
  meta.groundStaySeconds = input.combat.groundStaySeconds;
  const warnings: BuildWarning[] = [];
  const hero = sh ? sh.hero : dataset.heroes.find((h) => h.key === input.heroKey);
  if (!hero) {
    return {
      meta,
      report: {
        heroKey: input.heroKey,
        stats: emptyStats(),
        sources: [],
        unmodelled: [],
        summary: { weaponDps: 0, weaponSustainedDps: 0, fullComboDamage: 0, procDps: 0, procSustainedDps: 0 },
        approximate: false,
        warnings: [{ code: 'unknown_hero', message: `Unknown hero "${input.heroKey}".` }],
      },
    };
  }

  // ── validation ──
  let items: Item[];
  let heroAbilities: Array<Ability | undefined>;
  if (sh) {
    items = sh.items;
    heroAbilities = sh.heroAbilities;
    warnings.push(...sh.headWarnings);
  } else {
    if (tooMany) warnings.push({ code: 'too_many_items', message: `More than ${MAX_ITEMS} items; extra items ignored.` });
    const r = resolveItems(dataset, input);
    items = r.items;
    warnings.push(...r.warnings);
    heroAbilities = hero.abilityKeys.map((k) => dataset.abilities.find((a) => a.key === k));
  }
  warnings.push(...abilityWarnings(dataset, input, heroAbilities));
  warnings.push(...(sh ? sh.condWarnings : conditionWarnings(dataset, input)));

  // ── owners ──
  const abilityOwners: Owner[] = [];
  heroAbilities.forEach((a, i) => {
    const state = input.abilities[i];
    if (a && state !== undefined && state !== 'locked') abilityOwners.push(abilityOwner(a, state));
  });
  const itemOwners = sh ? sh.itemOwners : items.map(itemOwner);
  const owners = [...abilityOwners, ...itemOwners];

  // ── conditions ──
  const defs = new Map<string, ConditionDef>();
  const defOwner = new Map<string, Owner>();
  for (const c of dataset.globalConditions) defs.set(c.id, c);
  for (const o of owners) for (const c of o.conditions) { defs.set(c.id, c); defOwner.set(c.id, o); }
  // condition thresholds resolve at zero stats, and (M54) with no weapon or melee figures: the stats depend on the conditions
  const condValue = (id: string) => {
    const def = defs.get(id);
    if (!def) return { on: false, stacks: 0, isStacks: false };
    if (def.kind === 'context') {
      // M14: context § on when the input's distance / target health % `op` the threshold. User input is ignored.
      // The threshold resolves with zero spirit power and no ability stats (they depend on which conditions are on).
      const owner = defOwner.get(id);
      const t = conditionThreshold(def.threshold, owner ?? null, input.boons);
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
    if (raw === undefined) {
      const ov = def.kind === 'stacks' ? opts.stackOverrides?.get(id) : undefined;
      n = ov !== undefined ? ov : def.kind === 'toggle' ? (def.default ? 1 : 0) : def.default;
    }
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

  // ── M57: timed conditions ──
  // A timed condition (an ability's toggle or stacks condition with `lasts`) weights what it gates by the share of time it is up.
  // The share is min(1, lasts ÷ cooldown) here (`computeBuild` and everything read from it) or the fight's own (`opts.timedShares`).
  // `lasts` and the cooldown must be known before the stats are final, and the Dataset check forbids a timed modifier on the stats
  // that move them (ability cooldown, duration, charges, item cooldown; spirit power only where nothing scales with it), so a
  // pre-pass that resolves the stats with the timed modifiers left out reads them exactly.
  const timedDefs = new Map<string, Extract<ConditionDef, { kind: 'toggle' | 'stacks' }>>();
  for (const o of abilityOwners) for (const c of o.conditions) if ((c.kind === 'toggle' || c.kind === 'stacks') && c.lasts !== undefined) timedDefs.set(c.id, c);
  const timedOn = [...timedDefs.keys()].filter((id) => condValue(id).on);
  const overrides = opts.timedShares;
  const buildTimedInfos = (ctxFor: (o: Owner) => Env['ctx']): TimedInfo[] =>
    timedOn.map((id) => {
      const o = defOwner.get(id)!;
      const c = ctxFor(o);
      const lasts = Math.max(0, resolveValue(o, timedDefs.get(id)!.lasts!, c).value);
      const cd = hasPropAnywhere(o, 'AbilityCooldown') ? resolveValue(o, { prop: 'AbilityCooldown' }, c).value : 0;
      const cooldown = cd > 0 ? cd : null;
      return { id, ownerKey: o.key, lasts, cooldown, charges: chargesOf(o, c), steady: cooldown === null ? 1 : Math.min(1, lasts / cooldown) };
    });
  let timedInfos: TimedInfo[] | null = null;
  const shareOf = (id: string): number => overrides !== undefined ? overrides.get(id) ?? 1 : timedInfos?.find((t) => t.id === id)?.steady ?? 1;

  // ── stats ──
  // M20: derived gates. Spirit damage is decided from the presence of an active spirit profile, not its size.
  const gates: Gates = {
    headshots: input.combat.headshotRate > 0,
    spiritDamage: owners.some((o) => o.damage.some((p) => p.damageType === 'spirit' && p.minTier <= o.state && isOn(p.condition))),
  };
  let everyActive = collectActive(owners, (id) => condValue(id), gates);
  if (timedOn.length > 0 && everyActive.some((m) => m.mod.condition !== null && timedDefs.has(m.mod.condition))) {
    const isTimed = (m: ActiveMod): boolean => m.mod.condition !== null && timedDefs.has(m.mod.condition);
    if (overrides === undefined) {
      // pre-pass: the stats without the timed modifiers (cached with the tier-variant work, `Shared.r2Cache`)
      const nonExtra = everyActive.filter((m) => m.mod.extraCast !== true && !isTimed(m));
      const activePre = nonExtra.filter((m) => m.mod.appliesTo === undefined);
      const filteredPre = nonExtra.filter((m) => m.mod.appliesTo !== undefined);
      const sig = (ms: ActiveMod[]) => ms.map((m) => `${m.owner.key}@${m.owner.state}.${m.mod.id}*${m.mult}`).join(',');
      const resolvePre = (key: string, act: ActiveMod[]): StatsResult => {
        if (!sh) return resolveStats({ dataset, hero, input, items, active: act });
        const k = `pre|${gates.headshots ? 1 : 0}${gates.spiritDamage ? 1 : 0}|${key}`;
        const hit = sh.r2Cache.get(k);
        if (hit) return hit;
        const r = resolveStats({ dataset, hero, input, items, active: act });
        sh.r2Cache.set(k, r);
        return r;
      };
      const basePre = sig(activePre);
      timedInfos = buildTimedInfos((o) => {
        const mine = filteredPre.filter((m) => matchesAbility(m.mod.appliesTo, o, condValue));
        const dropped = o.slot === 4 ? activePre.filter((m) => m.mod.exceptUltimate === true) : [];
        if (mine.length === 0 && dropped.length === 0) return resolvePre(basePre, activePre).ctx;
        return resolvePre(`${basePre}|${sig(dropped)}|${sig(mine)}`, [...activePre.filter((m) => !dropped.includes(m)), ...mine]).ctx;
      });
    }
    everyActive = everyActive.map((m) => {
      if (!isTimed(m)) return m;
      const share = shareOf(m.mod.condition!);
      return { ...m, mult: m.mult * share, stacks: m.mult, share };
    });
  }
  // M31: `extraCast` modifiers carry no stat of their own, so they leave the stat pipeline. (M32's resistIgnoreChance
  // modifiers stay in it harmlessly: value 0, read separately below.)
  const extraCasts = everyActive.filter((m) => m.mod.extraCast === true);
  const allActive = everyActive.filter((m) => m.mod.extraCast !== true);
  // M19: modifiers with `appliesTo` leave the build-wide stats and apply per matching ability.
  const active = allActive.filter((m) => m.mod.appliesTo === undefined);
  const filtered = allActive.filter((m) => m.mod.appliesTo !== undefined);
  // Tier sets that leave the active modifiers (and the tiers their values read) unchanged resolve the same stats: reuse them.
  const modSig = (ms: ActiveMod[]) => ms.map((m) => `${m.owner.key}@${m.owner.state}.${m.mod.id}*${m.mult}`).join(',');
  let statsId = -1;
  let res: StatsResult;
  if (sh) {
    const key = `${gates.headshots ? 1 : 0}${gates.spiritDamage ? 1 : 0}|${modSig(active)}`;
    const hit = sh.statsCache.get(key);
    if (hit) ({ id: statsId, res } = hit);
    else {
      res = resolveStats({ dataset, hero, input, items, active });
      statsId = sh.statsCache.size;
      sh.statsCache.set(key, { id: statsId, res });
    }
  } else res = resolveStats({ dataset, hero, input, items, active });
  const { stats, ctx } = res;

  // enemy-side modifiers, plus the parry amp (M9: multiplicative +25%, scope all)
  const enemyMods: EnemyMod[] = [...res.enemyMods];
  const parryMod: EnemyMod = { stat: 'amp_multiplicative', scope: 'all', value: 25, ownerKey: 'global.target_parried', citation: 'damage_amplification' };
  if (condValue('global.target_parried').on) enemyMods.push(parryMod);
  // lane mode: debuffs teammates already put on the target combine as if this build owned them (M8, M9)
  for (const t of input.targetMods) enemyMods.push({ stat: t.stat, scope: t.scope, value: t.value, ownerKey: t.ownerKey, citation: null });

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
  // A row is a pure function of the resolved stats (statsId), its owner (and tier), the conditions its profiles read and, for items,
  // the triggering hit. Tier variants reuse rows by that key; the later stages reassign row fields and never mutate them in place.
  const cachedRows = (key: string, make: () => DamageSourceResult[]): DamageSourceResult[] => {
    if (!sh) return make();
    const full = `${statsId}|${key}`;
    const hit = sh.rowCache.get(full);
    if (hit) return hit.map((r) => ({ ...r }));
    const rows = make();
    sh.rowCache.set(full, rows.map((r) => ({ ...r })));
    return rows;
  };
  const condIdsOf = rowCondIds;
  const condSig = (o: Owner): string => {
    const ids = sh?.condIds.get(o) ?? condIdsOf(o);
    if (ids.length === 0) return '';
    return ids.map((id) => { const c = condValue(id); return `${id}=${c.on ? 1 : 0}:${c.stacks}`; }).join(',');
  };
  const sources: DamageSourceResult[] = [];
  const ws = weaponStats(hero, hero.weapon, false, input.boons, res.totalSP, stats);
  sources.push(...cachedRows('weapon', () => [weaponSource(env, hero, hero.weapon, false, ws)]));
  if (hero.altFire) {
    const alt = weaponStats(hero, hero.altFire, true, input.boons, res.totalSP, stats);
    sources.push(...cachedRows('alt', () => [weaponSource(env, hero, hero.altFire!, true, alt)]));
  }
  sources.push(...cachedRows('melee', () => meleeSources(env)));
  /** M49: the resolution context each ability's rows were read with (M19's own stats when it has filtered modifiers). */
  const abilityCtx = new Map<Owner, typeof ctx>();
  for (const o of abilityOwners) {
    abilityCtx.set(o, ctx);
    const mine = filtered.filter((m) => matchesAbility(m.mod.appliesTo, o, condValue));
    // M19 note: exceptUltimate modifiers stay build-wide but the ultimate's own resolution leaves them out
    const dropped = o.slot === 4 ? active.filter((m) => m.mod.exceptUltimate === true) : [];
    if (mine.length === 0 && dropped.length === 0) {
      sources.push(...cachedRows(`a|${o.key}@${o.state}|${condSig(o)}`, () => profileSources(env, o, isOn)));
      continue;
    }
    // M19: resolve this ability's stats with its filtered modifiers added (and the excepted ones removed)
    const r2Sig = `${modSig(dropped)}|${modSig(mine)}`;
    const resolveR2 = () => resolveStats({ dataset, hero, input, items, active: [...active.filter((m) => !dropped.includes(m)), ...mine] });
    let r2: StatsResult;
    if (sh) {
      const k2 = `${statsId}|${r2Sig}`;
      const got = sh.r2Cache.get(k2);
      if (got) r2 = got;
      else { r2 = resolveR2(); sh.r2Cache.set(k2, r2); }
    } else r2 = resolveR2();
    abilityCtx.set(o, r2.ctx);
    const enemy2: EnemyMod[] = [...r2.enemyMods];
    if (condValue('global.target_parried').on) enemy2.push(parryMod);
    const rows = cachedRows(`a2|${o.key}@${o.state}|${condSig(o)}|${r2Sig}`, () => profileSources({ ...env, stats: r2.stats, ctx: r2.ctx, mit: { ...mit, enemyMods: enemy2 } }, o, isOn));
    for (const m of mine) {
      const step = fallbackStep(m.mod.appliesTo);
      if (step) for (const row of rows) row.trace = [...row.trace, step];
    }
    sources.push(...rows);
  }
  // Negative ability damage (a prop whose upgrade deltas push it below 0; viscous_telepunch tier 3 was one before the A6
  // scale-only Multiply fix) is clamped to 0, so it can't flow into the combo, extra casts or the M34 sum as a negative number.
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
  // M58: the ability-owned rows the bullets trigger (a bullet or headshot proc, a build-up) count as an item's do: over firing
  // seconds (weapon measure, fight) and as one hit in the combo, never as casts. `abilityVia` are the rows such a row fires
  // (`onTrigger`, or a build-up's triggered row): counted through their parent. M57: `meta.timedRows` are those gated by a timed condition.
  const abilityBullet = new Set<string>();
  const abilityVia = new Set<string>();
  for (const o of abilityOwners) {
    for (const p of o.damage as DamageProfile[]) {
      if (!isBulletTriggered(p)) continue;
      // static by profile (as an item's `viaTrigger`): whether the row exists is up to its tier and condition
      abilityBullet.add(`${o.key}.${p.id}`);
      if (p.condition !== null && timedDefs.has(p.condition) && p.minTier <= o.state && isOn(p.condition)) meta.timedRows.set(`${o.key}.${p.id}`, p.condition);
      if (p.kind === 'build_up') abilityVia.add(`${o.key}.${p.onTrigger}`);
      else if (p.kind === 'on_hit_proc') for (const id of p.onTrigger ?? []) abilityVia.add(`${o.key}.${id}`);
    }
  }
  /** An ability row that is a cast: not a bullet-triggered row and not one fired through such a row. */
  const isCast = (x: DamageSourceResult): boolean => x.origin.kind === 'ability' && !abilityBullet.has(x.id) && !abilityVia.has(x.id);
  // M53: the charges of each time-charged ability, on its rows (the fight's cast times and the combo read them)
  for (const o of abilityOwners) {
    const ch = chargesOf(o, abilityCtx.get(o) ?? ctx);
    if (ch === null) continue;
    meta.charges.set(o.key, ch);
    const step = { label: `${round4(ch.count)} charge(s), at least ${round4(ch.gapSeconds)} s apart; one restored per cooldown (M53)`, op: 'set' as const, operand: ch.count, result: ch.count, sourceKey: o.key, citation: null, assumption: null };
    for (const x of sources) {
      if (x.origin.kind !== 'ability' || x.origin.key !== o.key) continue;
      x.charges = { count: ch.count, gapSeconds: ch.gapSeconds };
      x.trace = [...x.trace, step];
    }
  }
  // M22: the triggering hit for `amountPctOfHit`: weapon bullet, light melee, and the ability hit. An item with an
  // ability_slot condition (or a slot_condition modifier) triggers on that imbued slot's hit; otherwise the first ability hit.
  const baseBullet = hero.weapon.bulletDamage + hero.perBoon.bulletDamage * input.boons; // M3 baseBullet
  // the ability rows are final before any item row is built: scan them once, not once per item
  const abilityHits = sources.filter((x) => isCast(x) && x.perHit.afterAmps > 0);
  const lightMelee = sources.find((x) => x.id === 'melee.light')?.perHit.afterAmps ?? null;
  const itemEnvFor = (o: Owner): Env => {
    let slotCond: string | null = null;
    for (const m of o.modifiers as Modifier[]) if (m.appliesTo?.kind === 'slot_condition') { slotCond = m.appliesTo.condition; break; }
    if (slotCond === null) slotCond = o.conditions.find((c) => c.kind === 'ability_slot')?.id ?? null;
    const slotWanted = slotCond === null ? null : condValue(slotCond).stacks;
    const pool = slotWanted === null ? abilityHits : abilityHits.filter((x) => x.origin.kind === 'ability' && x.origin.slot === slotWanted);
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
        melee: lightMelee,
        ability: hit?.perHit.afterAmps ?? null,
        baseBullet,
        abilityFinal: (triggering ?? hit)?.perHit.final ?? 0,
      },
    };
  };
  for (const o of itemOwners) {
    const ie = itemEnvFor(o);
    const th = ie.triggerHit!;
    sources.push(...cachedRows(`i|${o.key}|${condSig(o)}|${th.bullet},${th.melee},${th.ability},${th.baseBullet},${th.abilityFinal}`, () => profileSources(ie, o, isOn)));
  }

  // M38: how often a counted or ability-triggered proc may fire (its own cooldown, else the item's charge-up; Infinity = once)
  const procPeriod = (o: Owner, p: Extract<DamageProfile, { kind: 'on_hit_proc' }>, limited: boolean): number | null => {
    const chargeUp = 'AbilityChargeUpTime' in o.props;
    let period: number | null = null;
    if (p.cooldown !== null) {
      const c = resolveValue(o, p.cooldown, ctx).value;
      const r = chargeUp ? c : c * Math.max(0, 1 - stats.item_cooldown_pct.value / 100); // M18
      if (r > 0) period = r;
    }
    if (period === null && chargeUp) {
      const c = resolveValue(o, { prop: 'AbilityChargeUpTime' }, ctx).value;
      if (c > 0) period = c;
    }
    return period === null && limited ? Infinity : period;
  };
  const abilityKeysOf = (pred: (x: DamageSourceResult) => boolean): string[] =>
    uniq(sources.filter((x) => isCast(x) && pred(x)).map((x) => x.origin.key));
  const procInfo = new Map<string, { keys: string[]; mode: 'cast' | 'combo'; period: number | null }>();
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
        const ult = sources.some((x) => isCast(x) && x.origin.kind === 'ability' && x.origin.slot === 4 && x.perHit.afterAmps > 0);
        const fires = ult ? 1 : 0;
        procCount.set(row.id, fires);
        procInfo.set(row.id, { keys: abilityKeysOf((x) => x.origin.kind === 'ability' && x.origin.slot === 4 && x.perHit.afterAmps > 0), mode: 'cast', period: procPeriod(o, p, false) });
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
          if (!isCast(x) || x.damageType !== 'spirit') continue;
          // perUse is after mitigation; scale it back to after-amps by the row's own afterAmps / final ratio
          sum += x.perHit.final > 0 ? (x.perUse ?? 0) * (x.perHit.afterAmps / x.perHit.final) : x.perHit.afterAmps * (x.hitsPerUse ?? 1);
        }
        const fires = sum >= threshold ? 1 : 0;
        procCount.set(row.id, fires);
        procInfo.set(row.id, { keys: abilityKeysOf((x) => x.damageType === 'spirit'), mode: 'combo', period: procPeriod(o, p, false) });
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
        if (isCast(x) && x.origin.kind === 'ability' && x.damageType === 'spirit' && x.perHit.afterAmps >= threshold && (p.ultimateOnly !== true || x.origin.slot === 4)) qualifying.add(x.origin.key);
      }
      const limited = p.cooldown !== null || 'AbilityChargeUpTime' in o.props;
      const count = limited ? Math.min(qualifying.size, 1) : qualifying.size;
      procCount.set(row.id, count);
      procInfo.set(row.id, { keys: [...qualifying], mode: 'cast', period: procPeriod(o, p, limited) });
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
    // M53: an ability with N charges is cast N times in the combo
    if (s.origin.kind === 'ability') {
      // M58: an ability's bullet proc adds its hit once, as an item's does (not × charges: it is no cast; a timed one counts in full,
      // M57: one hit is a count, not a rate); a build-up and the rows a bullet row fires add nothing here (M26 adds the nested ones)
      if (abilityBullet.has(s.id)) { if (s.profileKind === 'on_hit_proc') combo += s.perHit.final; }
      else if (!abilityVia.has(s.id)) combo += (s.perUse ?? 0) * wholeCharges(meta.charges.get(s.origin.key)?.count); // M53: N charges, N casts
    } else if (s.origin.kind === 'item' && s.profileKind === 'on_hit_proc') combo += procCount.has(s.id) ? s.perUse ?? 0 : s.perHit.final;
    // M15: item damage rows (instant, dot, pulse, percent_health) add their perUse once; build-ups add nothing
    else if (s.origin.kind === 'item' && !viaTrigger.has(s.id) && (s.profileKind === 'instant' || s.profileKind === 'dot' || s.profileKind === 'pulse' || s.profileKind === 'percent_health')) combo += s.perUse ?? 0;
  }
  // M26: nested profiles a proc fires join the combo once per proc
  for (const o of [...itemOwners, ...abilityOwners]) {
    for (const p of o.damage as DamageProfile[]) {
      if (p.kind !== 'on_hit_proc' || !p.onTrigger || p.minTier > o.state || !isOn(p.condition)) continue;
      if (o.kind === 'ability' && !isBulletTriggered(p)) continue; // M58: only an ability's bullet procs (its other procs have no count)
      // a counted proc (M27/M34/M36) has already scaled its nested rows by the count
      for (const id of p.onTrigger) combo += byIdEarly.get(`${o.key}.${id}`)?.perUse ?? 0;
    }
  }
  // M31: combo second cast. One more cast of each matching ability; sustained adds the per-use sum ÷ the item's cooldown.
  // ASSUMPTION(A26): a full extra cast of every matching ability, no cast or travel time; Echo Shard's cooldown growth is not modelled.
  for (const m of extraCasts) {
    let extra = 0;
    let matched = 0;
    const shares = new Map<string, number>();
    for (const a of abilityOwners) {
      if (m.mod.appliesTo !== undefined && !matchesAbility(m.mod.appliesTo, a, condValue)) continue;
      matched++;
      let share = 0;
      for (const x of sources) {
        if (!isCast(x) || x.origin.kind !== 'ability' || x.origin.key !== a.key) continue; // M58: a bullet row is no cast
        extra += x.perUse ?? 0; // summed row by row as before (bit for bit)
        share += x.perUse ?? 0;
      }
      shares.set(a.key, share);
    }
    const o = m.owner;
    const cdRes = 'AbilityCooldown' in o.props ? resolveValue(o, { prop: 'AbilityCooldown' }, ctx) : null;
    const itemCdPct = !('AbilityChargeUpTime' in o.props) ? stats.item_cooldown_pct.value : 0; // M18
    const cooldown = cdRes && cdRes.value > 0 ? cdRes.value * Math.max(0, 1 - itemCdPct / 100) : null;
    if (matched === 0 || extra === 0) continue; // M7: every matching ability locked or damage-free: no row
    combo += extra;
    meta.extraCastShares.set(`${o.key}.extra_cast`, shares);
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
  // M38: the weapon's magazine timeline. The first magazine holds the shown clip (M35 rounds included), later ones the cycle clip.
  const firingRps = ws.firingRps.value;
  if (firingRps > 0) {
    meta.weapon = {
      firstFireSeconds: ws.clipSize.value / firingRps,
      cycleFireSeconds: cycleClip / firingRps,
      firstReloadSeconds: reloadSeconds(hero.weapon, ws.clipSize.value, stats.reload_time_pct.value),
      reloadSeconds: reloadSeconds(hero.weapon, cycleClip, stats.reload_time_pct.value),
    };
  }
  const procIds = new Set<string>();
  const viaBuildUp = new Set<string>();
  // M58: an ability's bullet-triggered rows count here as an item's do (only those: its other rows are casts)
  for (const o of [...itemOwners, ...abilityOwners]) {
    for (const p of o.damage as DamageProfile[]) {
      if (o.kind === 'ability' && !abilityBullet.has(`${o.key}.${p.id}`)) continue;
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
        // M59: a per-target cooldown (ability cooldown reduction applies only through a `cooldown` scale on its prop, A14)
        let cooldown: number | null = null;
        if (p.cooldown != null) {
          const cr = resolveValue(o, p.cooldown, abilityCtx.get(o) ?? ctx);
          if (cr.value > 0) {
            cooldown = cr.value;
            bu.assumptions = uniq([...bu.assumptions, ...cr.assumptions]);
          }
        }
        const rate = (hps: number) => {
          let r = hps / bu.shotsToTrigger!;
          // M59: the trigger rate is at most 1 / cooldown (the meter keeps filling while the status is on cooldown)
          if (cooldown !== null) r = Math.min(r, 1 / cooldown);
          // ASSUMPTION(A24): a triggered effect can't re-trigger while it is active: rate <= 1 / duration
          if (trig.durationSeconds !== null && trig.durationSeconds > 0) r = Math.min(r, 1 / trig.durationSeconds);
          return r;
        };
        if (cooldown !== null) {
          meta.buildUps.set(`${o.key}.${p.id}`, { shots: bu.shotsToTrigger, hps: hpsFiring, cooldown, duration: trig.durationSeconds, perFire: trig.perUse ?? 0 });
          bu.trace = [...bu.trace, { label: `Per-target cooldown ${round4(cooldown)} s: triggers per second ≤ min(${round4(hpsFiring)} hits per second / ${bu.shotsToTrigger} shots, 1 / ${round4(cooldown)})`, op: 'set', operand: cooldown, result: rate(hpsFiring), sourceKey: o.key, citation: 'build_up', assumption: null }];
        }
        bu.perSecond = rate(hpsFiring) * (trig.perUse ?? 0);
        bu.sustainedPerSecond = rate(hpsSustained) * (trig.perUse ?? 0);
        bu.assumptions = uniq([...bu.assumptions, 'A24']);
        bu.approximate = true;
      }
      if (p.kind === 'build_up' || (p.kind === 'on_hit_proc' && (p.trigger === 'bullet' || p.trigger === 'headshot'))) procIds.add(`${o.key}.${p.id}`);
    }
  }
  // M57: outside a fight a bullet row gated by a timed condition counts its per-second figure × the steady share (in a fight the
  // firing seconds inside the windows count instead: `opts.timedShares` given, the row keeps its while-up figure)
  if (overrides === undefined && meta.timedRows.size > 0) {
    timedInfos ??= buildTimedInfos((o) => abilityCtx.get(o) ?? ctx);
    for (const [rid, cid] of meta.timedRows) {
      const row = byId.get(rid);
      const share = timedInfos.find((t) => t.id === cid)?.steady ?? 1;
      if (!row || share === 1) continue;
      if (row.perSecond !== null) row.perSecond *= share;
      if (row.sustainedPerSecond !== null) row.sustainedPerSecond *= share;
      row.approximate = true;
      row.trace = [...row.trace, { label: `Timed (${cid}): up ${round4(share)} of the time, so the per-second figure × ${round4(share)} (M57)`, op: 'mul', operand: share, result: row.sustainedPerSecond ?? row.perSecond ?? 0, sourceKey: row.origin.key, citation: null, assumption: null }];
    }
  }
  let procDps = 0;
  let procSustainedDps = 0;
  for (const x of sources) {
    if ((x.origin.kind === 'item' || abilityBullet.has(x.id)) && procIds.has(x.id) && !viaBuildUp.has(x.id)) {
      procDps += x.perSecond ?? 0;
      procSustainedDps += x.sustainedPerSecond ?? x.perSecond ?? 0;
    }
  }

  // ── M38 fight roles ──
  for (const o of [...itemOwners, ...abilityOwners]) {
    for (const p of o.damage as DamageProfile[]) {
      if (p.minTier > o.state || !isOn(p.condition)) continue;
      if (o.kind === 'ability' && !isBulletTriggered(p)) continue; // M58: an ability's other rows are casts (no role)
      const id = `${o.key}.${p.id}`;
      if (p.kind === 'build_up') {
        meta.roles.set(`${o.key}.${p.onTrigger}`, { kind: 'skip' });
        const bc = meta.buildUps.get(id);
        // M59: a build-up with a cooldown triggers discretely; any other is a rate over firing seconds
        meta.roles.set(id, bc !== undefined ? { kind: 'trigger', ...bc } : { kind: 'rate', magazineLimited: false });
      } else if (p.kind === 'on_hit_proc') {
        for (const nid of p.onTrigger ?? []) meta.roles.set(`${o.key}.${nid}`, { kind: 'skip' });
        if (p.trigger === 'bullet' || p.trigger === 'headshot') {
          meta.roles.set(id, { kind: 'rate', magazineLimited: p.magazineLimited === true });
        } else if (p.trigger === 'ability_damage') {
          const row = byId.get(id);
          if (!row) continue;
          const count = procCount.get(id);
          const info = procInfo.get(id) ?? { keys: abilityKeysOf((x) => x.perHit.afterAmps > 0), mode: 'cast' as const, period: procPeriod(o, p, false) };
          const nested = (p.onTrigger ?? []).flatMap((nid) => {
            const nr = byId.get(`${o.key}.${nid}`);
            if (!nr) return [];
            return [{ id: nr.id, perFire: count === undefined ? nr.perUse ?? 0 : count === 0 ? 0 : (nr.perUse ?? 0) / count }];
          });
          const perFire = count === undefined ? row.perUse ?? 0 : count === 0 ? 0 : (row.perUse ?? 0) / count;
          meta.roles.set(id, { kind: 'proc', ...info, perFire, nested });
        } else meta.roles.set(id, { kind: 'skip' }); // melee triggers: no fight model
      }
    }
  }
  // M42: zone profiles and the zone toggles that are on (the fight counts them on only while the target stands in the area)
  for (const o of owners) {
    for (const p of o.damage as DamageProfile[]) {
      if ((p.kind === 'dot' || p.kind === 'pulse') && p.zone === true && byId.has(`${o.key}.${p.id}`)) meta.zoneRows.add(`${o.key}.${p.id}`);
      // M49: a channel row the build counts locks the weapon for its own duration (`true`) or the given seconds from each cast
      if ((p.kind === 'dot' || p.kind === 'instant') && p.channel !== undefined) {
        const row = byId.get(`${o.key}.${p.id}`);
        if (row) {
          const len = p.channel === true ? row.durationSeconds ?? 0 : resolveValue(o, p.channel.duration, abilityCtx.get(o) ?? ctx).value;
          if (len > 0) meta.channels.set(row.id, len);
        }
      }
    }
  }
  for (const [id, def] of defs) {
    if (def.kind === 'toggle' && def.zone === true && condValue(id).on) meta.zoneConds.push({ id, ownerKey: defOwner.get(id)?.key ?? null });
  }
  // M38: stacks conditions that store a ramp, and that the build's conditions don't set, follow the ramp during a fight
  for (const [id, def] of defs) {
    const owner = defOwner.get(id);
    if (def.kind !== 'stacks' || def.ramp === undefined || owner === undefined) continue;
    const max = resolveValue(owner, def.max, ctx).value;
    const cap = Math.min(resolveValue(owner, def.ramp.cap, ctx).value, max);
    meta.ramps.push({
      id,
      cap,
      ...(def.ramp.perSecond !== undefined ? { perSecond: resolveValue(owner, def.ramp.perSecond, ctx).value } : {}),
      ...(def.ramp.secondsToMax !== undefined ? { secondsToMax: resolveValue(owner, def.ramp.secondsToMax, ctx).value } : {}),
      // M60: stacks per bullet hit: hits per second while firing × (perHit + headshotBonus × the settings' headshot rate)
      ...(def.ramp.perHit !== undefined
        ? { perFiringSecond: env.weaponHps * (resolveValue(owner, def.ramp.perHit, ctx).value + (def.ramp.headshotBonus !== undefined ? resolveValue(owner, def.ramp.headshotBonus, ctx).value : 0) * input.combat.headshotRate) }
        : {}),
      explicit: input.conditions[id] !== undefined,
    });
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
  for (const o of owners) for (const p of o.damage as DamageProfile[]) if (p.kind === 'on_hit_proc') triggerOf.set(`${o.key}.${p.id}`, p.trigger); // M58: an ability's bullet procs too
  const isWeaponRow = (s: DamageSourceResult) => s.origin.kind === 'weapon' || s.origin.kind === 'alt_fire';
  const isMeleeRow = (s: DamageSourceResult) => s.origin.kind === 'melee_light' || s.origin.kind === 'melee_heavy';
  const isBulletProc = (s: DamageSourceResult) => { const t = triggerOf.get(s.id); return t === 'bullet' || t === 'headshot'; };
  const isAbilityOrItem = (s: DamageSourceResult) => s.origin.kind === 'ability' || s.origin.kind === 'item';
  const profileOf = new Map<string, { o: Owner; p: DamageProfile }>();
  for (const o of abilityOwners) for (const p of o.damage as DamageProfile[]) profileOf.set(`${o.key}.${p.id}`, { o, p });
  // the item owners are the same for every tier set: index them once
  const itemProfiles = sh ? sh.itemProfiles : new Map<string, { o: Owner; p: DamageProfile }>();
  if (!sh) for (const o of itemOwners) for (const p of o.damage as DamageProfile[]) itemProfiles.set(`${o.key}.${p.id}`, { o, p });
  const profileFor = (id: string) => profileOf.get(id) ?? itemProfiles.get(id);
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
  // Memoised per row: the scale types of every prop the row reads, at the owner's tier (the same answer for every stat asked about)
  const scaleTypesOf = sh ? sh.scaleCache : new Map<string, Set<string>>();
  const scaleByRow = new Map<DamageSourceResult, Set<string>>();
  const rowScales = (s: DamageSourceResult, ...types: string[]): boolean => {
    let set = scaleByRow.get(s);
    if (set === undefined) {
      const e = profileFor(s.id);
      if (e === undefined) return false;
      const ck = e.o.kind === 'item' ? s.id : `${e.o.key}@${e.o.state}|${s.id}`; // items have one tier
      set = scaleTypesOf.get(ck);
      if (set === undefined) {
        set = new Set<string>();
        for (const k of propsOf(e.o, e.p)) for (const sc of applyUpgrades(e.o, k).scales) set.add(sc.type);
        scaleTypesOf.set(ck, set);
      }
      scaleByRow.set(s, set);
    }
    return types.some((t) => set.has(t));
  };
  /** Is the row's duration lengthened by ability_duration_pct: a duration-scaled prop (A14), or an item's duration (E16/M29)? */
  const rowDuration = (s: DamageSourceResult): boolean => {
    const e = profileFor(s.id);
    if (!e) return false;
    const d = 'duration' in e.p ? (e.p as { duration?: ValueRef | null }).duration : undefined;
    if (d === undefined || d === null) return false;
    if (e.o.kind === 'item') return true;
    // M50: a product duration is lengthened when any of its prop factors is
    const refs = 'product' in d ? d.product : [d];
    return refs.some((r) => 'prop' in r && applyUpgrades(e.o, r.prop).scales.some((sc) => sc.type === 'duration'));
  };
  /** Does this stat change the numbers of this row? `taints` = false means list only. */
  const statAffects = (stat: StatKey, s: DamageSourceResult): { hit: boolean; taints: boolean } => {
    const yes = { hit: true, taints: true };
    const no = { hit: false, taints: false };
    switch (stat) {
      case 'weapon_damage_pct':
        // M54: weapon % also reaches a row whose props carry a weapon or melee scale (melee at 50%, through L and H)
        return isWeaponRow(s) || isBulletProc(s) || rowScales(s, 'melee', 'heavy_melee', 'weapon_damage_increase', 'weapon_power') ? yes : no;
      case 'flat_weapon_damage': case 'headshot_flat_damage': case 'fire_rate_pct':
      case 'clip_size_pct': case 'clip_size_flat': case 'bullet_speed_pct': case 'falloff_range_pct':
      case 'crit_bonus_scale_pct': case 'reload_time_pct':
        return isWeaponRow(s) || isBulletProc(s) ? yes : no;
      case 'melee_damage_pct':
        return isMeleeRow(s) || rowScales(s, 'melee', 'heavy_melee') ? yes : no; // M54: through L and H
      case 'heavy_melee_damage_pct':
        return isMeleeRow(s) || rowScales(s, 'heavy_melee') ? yes : no; // M54: through H
      case 'spirit_power': case 'spirit_power_pct': {
        // by the row's actual scaling: a referenced prop with a spirit scale, heavy melee's hero scaling, or the weapon's (A8);
        // M54: a heavy_melee scale reads H (hero heavy melee spirit scaling), a weapon_power scale reads B (bullet spirit scaling)
        if (isWeaponRow(s)) { const k = hero.spiritScaling; return k.bulletDamage !== 0 || k.roundsPerSecond !== 0 || k.fireRatePct !== 0 || k.clipSize !== 0 ? yes : no; }
        if (s.origin.kind === 'melee_heavy') return hero.spiritScaling.heavyMelee !== 0 ? yes : no;
        if (hero.spiritScaling.heavyMelee !== 0 && rowScales(s, 'heavy_melee')) return yes;
        if (hero.spiritScaling.bulletDamage !== 0 && rowScales(s, 'weapon_power')) return yes;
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
    // M54: weapon %, melee % and heavy melee % reach a row through its own weapon or melee scale whatever the row's damage type
    // (the scale reads the stat total), so for those the scope is not checked when the row's scales match
    const viaScale = SCALE_REACH[m.mod.stat as keyof typeof SCALE_REACH];
    for (const s of sources) {
      if (!(viaScale !== undefined && rowScales(s, ...viaScale)) && !scopeMatches(m.mod.scope, s.damageType)) continue;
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

  meta.timed = overrides === undefined ? (timedInfos ??= buildTimedInfos((o) => abilityCtx.get(o) ?? ctx)) : [];

  const approximate = sources.some((s) => s.approximate || s.modelStatus === 'auto' || s.modelStatus === 'unmodelled') || unmodelled.length > 0;

  // M41: debuff timing of an owned item, resolved on demand (only lane mode asks)
  const itemTiming = (itemKey: string): { durationS: number; cooldownS: number } | null => {
    const o = itemOwners.find((x) => x.key === itemKey);
    if (!o || !('AbilityDuration' in o.props) || !('AbilityCooldown' in o.props)) return null;
    const durationS = resolveValue(o, { prop: 'AbilityDuration' }, ctx).value;
    const c = resolveValue(o, { prop: 'AbilityCooldown' }, ctx).value;
    const itemCdPct = !('AbilityChargeUpTime' in o.props) ? stats.item_cooldown_pct.value : 0; // M18
    return { durationS, cooldownS: c * Math.max(0, 1 - itemCdPct / 100) };
  };

  return {
    meta,
    ownEnemyMods: res.enemyMods,
    itemTiming,
    report: {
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
    },
  };
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** M54: the scale types through which a weapon %, melee % or heavy melee % stat reaches an ability row (as in `statAffects`). */
const SCALE_REACH = {
  weapon_damage_pct: ['melee', 'heavy_melee', 'weapon_damage_increase', 'weapon_power'],
  melee_damage_pct: ['melee', 'heavy_melee'],
  heavy_melee_damage_pct: ['heavy_melee'],
} as const;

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

