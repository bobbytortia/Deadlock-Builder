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

export interface RelevanceContext {
  /** Some ability of the hero, or some proc in the item pool, scales with weapon damage (so the combo reads weapon stats). */
  weaponFeedsCombo: boolean;
  /** A minimum-EHP constraint is set, so defensive stats can matter on any item. */
  needsDefence: boolean;
}

export function relevantStats(kind: MeasureKind, ctx: RelevanceContext): ReadonlySet<StatKey> {
  const out = new Set<StatKey>(COMMON_STATS);
  if (kind === 'weapon' || kind === 'fight' || ctx.weaponFeedsCombo) for (const s of WEAPON_STATS) out.add(s);
  if (kind === 'combo' || kind === 'fight') for (const s of ABILITY_STATS) out.add(s);
  if (ctx.needsDefence) for (const s of DEFENSIVE_STATS) out.add(s);
  return out;
}

/** True when the hero has an ability that scales with weapon damage. */
export function heroScalesWithWeapon(dataset: Dataset, heroKey: string): boolean {
  for (const a of dataset.abilities) {
    if (a.heroKey !== heroKey) continue;
    const check = (scales: ReadonlyArray<{ type: string }>): boolean => scales.some((s) => s.type === 'weapon_damage' || s.type === 'weapon_damage_increase' || s.type === 'weapon_power');
    for (const p of Object.values(a.props)) if (check(p.value.scales)) return true;
    for (const u of a.upgrades) for (const d of Object.values(u.deltas)) if (check(d.scales)) return true;
  }
  return false;
}

/** True when some item proc takes a percentage of the triggering hit (so weapon stats feed it). */
export function itemsHaveHitPctProcs(items: ReadonlyArray<Item>): boolean {
  return items.some((i) => i.damage.some((p) => p.kind === 'on_hit_proc' && (p.amountPctOfHit != null || p.amountPctOf != null)));
}

/**
 * An item can raise the measure when it has any damage profile, an imbue, an extra-cast or armor-piercing modifier, or a
 * modifier on a stat the measure reads. Green items are never judged here (the caller keeps them for the quota).
 */
export function isItemRelevant(item: Item, kind: MeasureKind, ctx: RelevanceContext): boolean {
  if (item.damage.length > 0 || item.isImbue) return true;
  const stats = relevantStats(kind, ctx);
  return item.modifiers.some((m) => stats.has(m.stat) || m.extraCast === true || m.resistIgnoreChance !== undefined);
}
