import type { Curation } from '../types.ts';
import { cid, context, modifier, prop, source } from './batch6-kit.ts';

/**
 * Sharpshooter (upgrade_sharpshooter), wiki page Sharpshooter rev 204537.
 * Context: a bigger Long Range. Bonus weapon damage % strictly beyond LongRangeBonusWeaponPowerMinRange.
 */
const K = 'upgrade_sharpshooter';

export const curation: Curation = {
  source: source('Sharpshooter', 204537),
  damage: [],
  modifiers: [
    modifier({ id: 'sharpshooter_weapon_damage', stat: 'weapon_damage_pct', value: prop('LongRangeBonusWeaponPower'), scope: 'weapon', condition: cid(K, 'beyond_range'), citation: 'weapon_damage' }),
  ],
  conditions: [
    context(K, 'beyond_range', 'Target beyond the minimum range', 'distance', 'gt', prop('LongRangeBonusWeaponPowerMinRange')),
  ],
  modelNotes:
    'As Long Range. The page is empty apart from the infobox, so the tooltip decides. Innate weapon damage %, range % and bullet speed are automatic modifiers.',
};
