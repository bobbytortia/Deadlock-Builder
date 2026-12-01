/** Witchmail (rev 214635): heavy spirit hits you take cut a random ability's cooldown. Batch 8. */
import type { Curation } from '../types.ts';
import { wikiSource } from './batch8-kit.ts';

export const curation: Curation = {
  source: wikiSource('Witchmail', 214635),
  damage: [],
  modifiers: [],
  conditions: [],
  modelNotes:
    'Spirit power and spirit resist are applied automatically as innate stats. The cooldown cut per heavy hit depends on incoming damage, which the calculator does not model, so it is deferred (as Return Fire). ' +
    'CooldownReduction (7) is not applied: no tooltip section or page text supports it as a passive cooldown reduction.',
};
