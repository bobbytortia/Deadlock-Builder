/**
 * Which item effects can move each measure. This is the single place that maps a measure to the StatKeys that feed it
 * (spec 5.1). Pruning must never drop an item that could be in an optimal build, so every mapping errs on the side of
 * keeping the item.
 */
import type { Dataset, MeasureKind, StatKey } from '@dbm/schema';

type Item = Dataset['items'][number];

/** Weapon damage per bullet and rate: what the sustained weapon DPS (and bullet-triggered procs) read. */
export const WEAPON_STATS: ReadonlySet<StatKey> = new Set<StatKey>([
  'weapon_damage_pct',
  'flat_weapon_damage',
  'headshot_flat_damage',
  'fire_rate_pct',
  'clip_size_pct',
  'clip_size_flat',
  'falloff_range_pct',
  'crit_bonus_scale_pct',
  'reload_time_pct',
]);

/** Shared by every measure: target-side and proc-side stats (amps, shred, spirit power for proc scaling, cooldowns). */
export const COMMON_STATS: ReadonlySet<StatKey> = new Set<StatKey>([
  'spirit_power',
  'spirit_power_pct',
  'item_cooldown_pct',
  'bullet_resist_shred',
  'spirit_resist_shred',
  'amp_additive',
  'amp_multiplicative',
  'amp_instance',
  'spirit_damage_reduction',
]);

/** Ability-side stats (the combo and the fight's ability casts). */
export const ABILITY_STATS: ReadonlySet<StatKey> = new Set<StatKey>([
  'ability_duration_pct',
  'ability_range_pct',
  'ability_cooldown_pct',
  'ability_charges',
]);

/** Defensive stats: matter only for effective health (a minimum-EHP constraint), and for the green tie-break. */
export const DEFENSIVE_STATS: ReadonlySet<StatKey> = new Set<StatKey>(['max_health', 'max_health_pct', 'bullet_resist', 'spirit_resist']);

/** Melee damage stats: read only when some pooled proc takes a percentage of a melee hit. */
export const MELEE_STATS: ReadonlySet<StatKey> = new Set<StatKey>(['melee_damage_pct', 'heavy_melee_damage_pct']);

export interface RelevanceContext {
  /**
   * Some ability of the hero, or some proc in the item pool, scales with weapon damage (so the combo reads weapon stats). M54: a
   * melee-scaled ability counts (melee reads weapon % at 50%).
   */
  weaponFeedsCombo: boolean;
  /** M54: some ability of the hero has a `melee` or `heavy_melee` scale, so the melee stats feed its rows in every measure. */
  meleeFeedsAbilities?: boolean;
  /** Some pooled proc takes a percentage of an ability hit, so ability stats feed it in every measure. */
  abilityFeedsProcs?: boolean;
  /** Some pooled proc takes a percentage of a melee hit, so melee stats feed it. */
  meleeFeedsProcs?: boolean;
  /** A minimum-EHP constraint is set, so defensive stats can matter on any item. */
  needsDefence: boolean;
  /**
   * M56: the stats the hero's abilities give through their modifiers (any tier, any condition). An ability's buff changes what
   * the measures read (the weapon measure now reads ability tiers, and a weapon or cooldown buff meets the items' own), so an
   * item on a stat in a family an ability gives stays in every measure (keeping an item is always safe).
   */
  abilityGivenStats?: ReadonlySet<StatKey>;
}

export function relevantStats(kind: MeasureKind, ctx: RelevanceContext): ReadonlySet<StatKey> {
  const out = new Set<StatKey>(COMMON_STATS);
  if (kind === 'weapon' || kind === 'fight' || ctx.weaponFeedsCombo) for (const s of WEAPON_STATS) out.add(s);
  if (kind === 'combo' || kind === 'fight' || ctx.abilityFeedsProcs === true) for (const s of ABILITY_STATS) out.add(s);
  if (ctx.meleeFeedsProcs === true || (ctx.meleeFeedsAbilities === true && kind !== 'weapon')) for (const s of MELEE_STATS) out.add(s);
  if (ctx.needsDefence) for (const s of DEFENSIVE_STATS) out.add(s);
  // M56: a stat an ability modifier gives pulls in its whole family (weapon, ability, melee, defensive) for every measure
  const given = ctx.abilityGivenStats;
  if (given !== undefined && given.size > 0) {
    for (const family of [WEAPON_STATS, ABILITY_STATS, MELEE_STATS, DEFENSIVE_STATS]) {
      if ([...given].some((g) => family.has(g))) for (const s of family) out.add(s);
    }
  }
  return out;
}

const WEAPON_SCALES: ReadonlySet<string> = new Set(['weapon_damage', 'weapon_damage_increase', 'weapon_power', 'melee', 'heavy_melee']);
const MELEE_SCALES: ReadonlySet<string> = new Set(['melee', 'heavy_melee']);

/** True when the hero has an ability prop (any tier) with a scale type in `types`. */
function heroHasScale(dataset: Dataset, heroKey: string, types: ReadonlySet<string>): boolean {
  for (const a of dataset.abilities) {
    if (a.heroKey !== heroKey) continue;
    const check = (scales: ReadonlyArray<{ type: string }>): boolean => scales.some((s) => types.has(s.type));
    for (const p of Object.values(a.props)) if (check(p.value.scales)) return true;
    // a delta scale with multiply only scales an existing scale of its type (A6, S8), which the checks above already see
    for (const u of a.upgrades) for (const d of Object.values(u.deltas)) if (check(d.scales.filter((s) => !s.multiply))) return true;
  }
  return false;
}

/**
 * True when the hero has an ability that scales with weapon damage: a weapon scale, or (M54) a melee scale, since light and
 * heavy melee read weapon % at 50%. Every ability prop counts, row or not (keeping an item is always safe).
 */
export function heroScalesWithWeapon(dataset: Dataset, heroKey: string): boolean {
  return heroHasScale(dataset, heroKey, WEAPON_SCALES);
}

/** M54: true when the hero has an ability with a `melee` or `heavy_melee` scale (melee % and heavy melee % feed it). */
export function heroScalesWithMelee(dataset: Dataset, heroKey: string): boolean {
  return heroHasScale(dataset, heroKey, MELEE_SCALES);
}

/**
 * M58: true when one of the hero's abilities owns a bullet- or headshot-triggered proc or a build-up. Its rate reads the weapon's
 * fire rate and clip in every measure that counts it (weapon, fight) and its hit reads the weapon stats the combo and amps read,
 * so weapon items stay relevant in every measure (keeping an item is always safe).
 */
export function heroHasBulletRow(dataset: Dataset, heroKey: string): boolean {
  return dataset.abilities.some((a) => a.heroKey === heroKey && a.damage.some((p) => p.kind === 'build_up' || (p.kind === 'on_hit_proc' && (p.trigger === 'bullet' || p.trigger === 'headshot'))));
}

/** M56: every stat a modifier of one of the hero's abilities gives (any tier, condition and target). */
export function abilityGivenStats(dataset: Dataset, heroKey: string): Set<StatKey> {
  const out = new Set<StatKey>();
  for (const a of dataset.abilities) if (a.heroKey === heroKey) for (const m of a.modifiers) out.add(m.stat);
  return out;
}

/** The pool-dependent parts of the context: which %-of-hit procs exist (they read the stats of the hit that triggers them). */
export function relevanceContext(dataset: Dataset, heroKey: string, items: ReadonlyArray<Item>, needsDefence: boolean): RelevanceContext {
  const pct = items.flatMap((i) => i.damage).filter((p) => p.kind === 'on_hit_proc' && (p.amountPctOfHit != null || p.amountPctOf != null));
  const trig = (t: string): boolean => pct.some((p) => p.kind === 'on_hit_proc' && p.trigger === t);
  return {
    weaponFeedsCombo: heroScalesWithWeapon(dataset, heroKey) || heroHasBulletRow(dataset, heroKey) || trig('bullet') || trig('headshot'),
    meleeFeedsAbilities: heroScalesWithMelee(dataset, heroKey),
    abilityFeedsProcs: trig('ability_damage'),
    meleeFeedsProcs: trig('melee'),
    needsDefence,
    abilityGivenStats: abilityGivenStats(dataset, heroKey),
  };
}

/**
 * An item can raise the measure when it has any damage profile, an imbue, an extra-cast or armor-piercing modifier, a modifier
 * on a stat the measure reads, or when its slot's category investment (M11: weapon slot adds weapon damage %, spirit slot adds
 * spirit power, vitality adds max health) feeds the measure. Green items are never dropped by the caller.
 */
export function isItemRelevant(item: Item, kind: MeasureKind, ctx: RelevanceContext): boolean {
  if (item.damage.length > 0 || item.isImbue) return true;
  const stats = relevantStats(kind, ctx);
  const investment: StatKey = item.slot === 'weapon' ? 'weapon_damage_pct' : item.slot === 'spirit' ? 'spirit_power' : 'max_health_pct';
  if (stats.has(investment)) return true;
  return item.modifiers.some((m) => stats.has(m.stat) || m.extraCast === true || m.resistIgnoreChance !== undefined);
}
