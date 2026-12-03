import type { BuildType, DamageProfile, DamageSourceResult } from '@dbm/schema';

/** M43: how a fight row's damage reaches the target. */
export type Delivery = 'gun' | 'spirit';

/** M58: a row the bullets trigger: a bullet or headshot proc, or a build-up. Counted over firing seconds, an item's or an ability's. */
export function isBulletTriggered(profile: DamageProfile): boolean {
  return profile.kind === 'build_up' || (profile.kind === 'on_hit_proc' && (profile.trigger === 'bullet' || profile.trigger === 'headshot'));
}

/**
 * M43 (A135): the delivery class of a fight row, from its origin and its own data profile (null: a row with no profile of its
 * own, the weapon or an extra cast, M31). The one definition the fight measure and the optimiser's bound both use.
 * - gun: the weapon row, every bullet- or headshot-triggered proc and every build-up, whatever its damage type and whoever owns
 *   it (M58: an ability's too);
 * - spirit: the other ability rows, item actives, DoTs and pulses, ability-triggered procs, extra casts;
 * - null: rows the fight does not count (melee, alt fire, melee-triggered procs).
 * A row nested in a proc (`onTrigger`) follows its parent: classify the parent's profile, not the nested one.
 */
export function deliveryOf(origin: DamageSourceResult['origin']['kind'], profile: DamageProfile | null): Delivery | null {
  switch (origin) {
    case 'weapon':
      return 'gun';
    case 'alt_fire':
    case 'melee_light':
    case 'melee_heavy':
      return null;
    case 'ability':
      // M58: an ability's bullet-triggered row is delivered as an item's bullet proc is (the gun); every other ability row is spirit
      return profile !== null && isBulletTriggered(profile) ? 'gun' : 'spirit';
    case 'item':
      if (profile === null) return 'spirit';
      if (profile.kind === 'build_up') return 'gun';
      if (profile.kind === 'on_hit_proc') {
        if (profile.trigger === 'bullet' || profile.trigger === 'headshot') return 'gun';
        if (profile.trigger === 'melee') return null;
        return 'spirit';
      }
      return 'spirit';
  }
}

/** M43: a row's weight in the measure: 1 for every row under `any` (or absent), else 1 for its own class and 0 for the other. */
export function deliveryWeight(damage: BuildType | undefined, delivery: Delivery | null): 0 | 1 {
  if (damage === undefined || damage === 'any') return 1;
  return delivery === damage ? 1 : 0;
}
