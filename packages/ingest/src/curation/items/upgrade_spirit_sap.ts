/** Spirit Sap (rev 204551): the active lowers a target's spirit resist. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, toggle, wikiSource } from './batch8-kit.ts';

const ON = 'item.upgrade_spirit_sap.active';

export const curation: Curation = {
  source: wikiSource('Spirit_Sap', 204551),
  damage: [],
  modifiers: [
    mod('spirit_shred', 'spirit_resist_shred', prop('MagicResistReduction'), { target: 'enemy', scope: 'spirit', condition: ON, citation: 'damage_resistance' }),
  ],
  conditions: [toggle(ON, 'Spirit Sap is on the target', true)],
  modelNotes:
    'You cast it yourself, so it is on by default (PA4). The cut to the target\'s spirit power does not change your damage and is not modelled.',
};
