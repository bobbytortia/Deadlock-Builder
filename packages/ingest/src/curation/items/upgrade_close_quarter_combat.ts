import type { Curation } from '../types.ts';
import { cid, context, modifier, prop, source } from './batch6-kit.ts';

/**
 * Point Blank (upgrade_close_quarter_combat), wiki page Point_Blank rev 204517.
 * Context: a bigger Close Quarters. Bonus weapon damage % within CloseRangeBonusDamageRange (inclusive).
 */
const K = 'upgrade_close_quarter_combat';

export const curation: Curation = {
  source: source('Point_Blank', 204517),
  damage: [],
  modifiers: [
    modifier({ id: 'point_blank_weapon_damage', stat: 'weapon_damage_pct', value: prop('CloseRangeBonusWeaponPower'), scope: 'weapon', condition: cid(K, 'within_range'), citation: 'weapon_damage' }),
  ],
  conditions: [
    context(K, 'within_range', 'Target within close range', 'distance', 'lte', prop('CloseRangeBonusDamageRange')),
  ],
  modelNotes:
    'As Close Quarters (same props, larger bonus). The slow on the target (SlowPercent) is not damage. Innate health and melee resist are automatic modifiers.',
};
