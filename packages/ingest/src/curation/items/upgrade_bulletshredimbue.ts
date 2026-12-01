import type { Curation } from '../types.ts';
import { cid, modifier, num, prop, source, stacks } from './batch6-kit.ts';

/**
 * Ballistic Enchantment (upgrade_bulletshredimbue), wiki page Ballistic_Enchantment rev 244360.
 * Stacks: WeaponPowerPerStack weapon damage % per unique hero the imbued ability damages, capped at 3 by the page.
 */
const K = 'upgrade_bulletshredimbue';

export const curation: Curation = {
  source: source('Ballistic_Enchantment', 244360),
  damage: [],
  modifiers: [
    modifier({ id: 'ballistic_weapon_damage', stat: 'weapon_damage_pct', value: prop('WeaponPowerPerStack'), scope: 'weapon', condition: cid(K, 'hero_stacks'), citation: 'stack' }),
  ],
  conditions: [
    stacks(K, 'hero_stacks', 'Unique heroes hit by the imbued ability', num(3), 1),
  ],
  modelNotes:
    'The cap of 3 hero stacks is only on the page (Notes: "despite not being listed"), not in the data, so the max is const 3 citing rev 244360. Default 1 stack: a single target is one unique hero. The imbued ability gets extra range (TechRangeMultiplier), which has no damage effect, so no slot filter is modelled.',
};
