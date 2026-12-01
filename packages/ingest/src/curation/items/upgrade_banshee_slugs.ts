/** Crippling Headshot (rev 205024): landing a headshot lowers the target's bullet and spirit resist. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, wikiSource } from './batch8-kit.ts';

export const curation: Curation = {
  source: wikiSource('Crippling_Headshot', 205024),
  damage: [],
  modifiers: [
    mod('bullet_shred', 'bullet_resist_shred', prop('BulletResistReduction'), {
      target: 'enemy',
      scope: 'weapon',
      requires: 'headshots',
      citation: 'damage_resistance',
    }),
    mod('spirit_shred', 'spirit_resist_shred', prop('MagicResistReduction'), {
      target: 'enemy',
      scope: 'spirit',
      requires: 'headshots',
      citation: 'damage_resistance',
    }),
  ],
  conditions: [],
  modelNotes:
    'Needs headshots, so both reductions are off when the headshot rate is 0. The headshot lands before the debuff, so the first one is not reduced (ignored in steady state); ' +
    'it does not stack with a teammate\'s copy. The healing reduction is not damage and is not modelled; DiminishingMultiplier is unexplained and unused.',
};
