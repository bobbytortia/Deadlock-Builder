/** Recharging Rush (rev 214692): enough weapon damage in a short window gives back a charge on each charged ability. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, num, toggle, wikiSource } from './batch8-kit.ts';

const ON = 'item.upgrade_rechargingbullets.triggered';

export const curation: Curation = {
  source: wikiSource('Recharging_Rush', 214692),
  damage: [],
  modifiers: [
    // ASSUMPTION(A26): one more cast of each charged ability. The modifier's stat and value are not used (M31).
    mod('second_cast', 'spirit_power', num(0), { condition: ON, appliesTo: { kind: 'charged' }, extraCast: true, assumptions: ['A26'] }),
  ],
  conditions: [toggle(ON, 'Recharging Rush triggered in combo', false)],
  modelNotes:
    'A toggle adds one more cast of each ability that has charges to the combo, off by default (it needs the weapon damage threshold within the window, so it is not assumed). ' +
    'Sustained adds that sum divided by the item cooldown. Abilities without charges are unaffected until an upgrade gives them charges. ' +
    'The innate ammo and weapon damage % are applied automatically.',
};
