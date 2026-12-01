import type { Curation } from '../types.ts';
import { cid, context, modifier, prop, source } from './batch6-kit.ts';

/**
 * Long Range (upgrade_long_range), wiki page Long_Range rev 204490.
 * Context: bonus weapon damage % while the target is strictly beyond LongRangeBonusWeaponPowerMinRange (tooltip "beyond Range").
 */
const K = 'upgrade_long_range';

export const curation: Curation = {
  source: source('Long_Range', 204490),
  damage: [],
  modifiers: [
    modifier({ id: 'long_range_weapon_damage', stat: 'weapon_damage_pct', value: prop('LongRangeBonusWeaponPower'), scope: 'weapon', condition: cid(K, 'beyond_range'), citation: 'weapon_damage' }),
  ],
  conditions: [
    context(K, 'beyond_range', 'Target beyond the minimum range', 'distance', 'gt', prop('LongRangeBonusWeaponPowerMinRange')),
  ],
  modelNotes:
    'Strict greater-than: off at exactly the threshold and at the default distance 0. The only melee it can boost is Viscous Puddle Punch (page trivia), so it is modelled on weapon damage. Innate range % is an automatic modifier (not applied by the engine yet).',
};
