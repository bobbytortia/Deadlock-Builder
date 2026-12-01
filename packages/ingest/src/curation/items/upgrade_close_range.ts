import type { Curation } from '../types.ts';
import { cid, context, modifier, prop, source } from './batch6-kit.ts';

/**
 * Close Quarters (upgrade_close_range), wiki page Close_Quarters rev 204425.
 * Context: bonus weapon damage % while the target is within CloseRangeBonusDamageRange (tooltip "within Range"; inclusive).
 */
const K = 'upgrade_close_range';

export const curation: Curation = {
  source: source('Close_Quarters', 204425),
  damage: [],
  modifiers: [
    modifier({ id: 'close_range_weapon_damage', stat: 'weapon_damage_pct', value: prop('CloseRangeBonusWeaponPower'), scope: 'weapon', condition: cid(K, 'within_range'), citation: 'weapon_damage' }),
  ],
  conditions: [
    context(K, 'within_range', 'Target within close range', 'distance', 'lte', prop('CloseRangeBonusDamageRange')),
  ],
  modelNotes:
    'The bonus is a weapon damage percent that adds into the weapon damage pool (A1) and reaches melee at 50% (M5). On while the input distance is at or below the data range; the page itself has no effect notes. Innate melee resist is already an automatic modifier.',
};
