/** Weakening Headshot (rev 204579): landing a headshot lowers the target's bullet resist. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, wikiSource } from './batch8-kit.ts';

export const curation: Curation = {
  source: wikiSource('Weakening_Headshot', 204579),
  damage: [],
  modifiers: [
    // PA3 with the E18 gate: off when the headshot rate is 0.
    mod('bullet_shred', 'bullet_resist_shred', prop('BulletResistReduction'), {
      target: 'enemy',
      scope: 'weapon',
      requires: 'headshots',
      citation: 'damage_resistance',
    }),
  ],
  conditions: [],
  modelNotes:
    'Needs headshots, so it is off when the headshot rate is 0. The first headshot is not itself reduced, which a steady-state calculator ignores. ' +
    'DiminishingMultiplier is not explained by the page or the tooltip and is not used.',
};
