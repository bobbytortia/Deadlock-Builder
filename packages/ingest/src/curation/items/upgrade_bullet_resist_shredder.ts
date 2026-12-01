/** Bullet Resist Shredder (rev 204422): your spirit damage puts a bullet-resist reduction on the target. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, wikiSource } from './batch8-kit.ts';

export const curation: Curation = {
  source: wikiSource('Bullet_Resist_Shredder', 204422),
  damage: [],
  modifiers: [
    // PA3 with the E18 gate: it only triggers when you deal spirit damage.
    mod('bullet_shred', 'bullet_resist_shred', prop('BulletArmorReduction'), {
      target: 'enemy',
      scope: 'weapon',
      requires: 'spirit_damage',
      citation: 'damage_resistance',
    }),
  ],
  conditions: [],
  modelNotes:
    'Not stacking: repeat hits only refresh the duration, and teammates can use it too. It triggers on spirit damage, so a build with no spirit damage source never applies it (derived gate, M20). ' +
    'The innate weapon damage % and bullet resist are applied automatically.',
};
