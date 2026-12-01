/** Spirit Shredder (rev 204553): your bullets put a spirit-resist reduction on the target. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, wikiSource } from './batch8-kit.ts';

export const curation: Curation = {
  source: wikiSource('Spirit_Shredder', 204553),
  damage: [],
  modifiers: [
    // PA3: a debuff your bullets apply is always on. The data value is negative; the engine uses its size (M8).
    mod('spirit_shred', 'spirit_resist_shred', prop('TechArmorDamageReduction'), { target: 'enemy', scope: 'spirit', citation: 'damage_resistance' }),
  ],
  conditions: [],
  modelNotes:
    'Spirit-resist reduction on the target, always on (PA3). The spirit lifesteal it grants allies against the target is a sustain effect and is not modelled.',
};
