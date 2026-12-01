import type { Curation } from '../types.ts';
import { cid, modifier, num, prop, source, stacks } from './batch6-kit.ts';

/**
 * Intensifying Magazine (upgrade_intensifying_clip), wiki page Intensifying_Magazine rev 245040.
 * Ramping stacks: weapon damage % from 0 up to BaseAttackDamagePercentAtMaxDuration while Fire is held, full after ShootDurationForMax seconds.
 */
const K = 'upgrade_intensifying_clip';

export const curation: Curation = {
  source: source('Intensifying_Magazine', 245040),
  damage: [],
  modifiers: [
    // ASSUMPTION(A62)
    modifier({ id: 'intensifying_weapon_damage', stat: 'weapon_damage_pct', value: prop('BaseAttackDamagePercentAtMaxDuration'), scope: 'weapon', condition: cid(K, 'ramp'), citation: 'weapon_damage', assumptions: ['A62'] }),
  ],
  conditions: [
    stacks(K, 'ramp', 'Ramp (assumes full stacks)', num(1), 1, { secondsToMax: prop('ShootDurationForMax'), cap: num(1) }),
  ],
  modelNotes:
    'One stack means the full ramp: default 1 of 1, label "assumes full stacks" (A62). The ramp is stored as seconds to max (ShootDurationForMax) for a later uptime model; the engine does not use it. Holding Fire keeps charging through the casts the page lists. Innate clip size is an automatic modifier.',
};
