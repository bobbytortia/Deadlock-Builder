/** Refresher (rev 204523): the active resets all ability cooldowns and charges, a second cast in the combo. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, num, toggle, wikiSource } from './batch8-kit.ts';

const USED = 'item.upgrade_ability_refresher.used';

export const curation: Curation = {
  source: wikiSource('Refresher', 204523),
  damage: [],
  modifiers: [
    // ASSUMPTION(A26): one full extra cast of every ability. The modifier's stat and value are not used (M31).
    mod('second_cast', 'spirit_power', num(0), { condition: USED, extraCast: true, assumptions: ['A26'] }),
  ],
  conditions: [toggle(USED, 'Refresher used in combo', false)],
  modelNotes:
    'A toggle adds one more cast of each ability to the combo, off by default. Sustained adds that sum divided by the item cooldown. ' +
    'The 0.6 s delay before cooldowns reset is not modelled. The item\'s resist stats are not applied by this curation.',
};
