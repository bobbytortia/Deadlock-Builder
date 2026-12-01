/** Cursed Relic (rev 245121): curses an enemy and cuts YOUR outgoing damage while the curse lasts. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, toggle, wikiSource } from './batch8-kit.ts';

const ON = 'item.upgrade_glitch.cursed';

export const curation: Curation = {
  source: wikiSource('Cursed_Relic', 245121),
  damage: [],
  modifiers: [
    // ASSUMPTION(A22): a negative additive amp on the damage you deal stands in for the outgoing-damage penalty.
    mod('outgoing_penalty', 'amp_additive', prop('OutgoingDamagePenaltyPercent'), {
      target: 'enemy',
      scope: 'all',
      condition: ON,
      citation: 'damage_amplification',
      assumptions: ['A22'],
    }),
  ],
  conditions: [toggle(ON, 'Cursed Relic curse active (cuts your damage)', false)],
  modelNotes:
    'While the curse lasts the tooltip cuts your own damage output; it is a penalty, so it is off by default (PA4). ' +
    'The curse itself (silence, disarm, buff removal) and its 0.3 s stun are not damage and are not modelled.',
};
