import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Healing Tempo (upgrade_healbuff), wiki page Healing_Tempo rev 214649.
 * Toggle buff: BonusFireRate for BuffDuration after you heal (default off).
 */
const K = 'upgrade_healbuff';

export const curation: Curation = {
  source: source('Healing_Tempo', 214649),
  damage: [],
  modifiers: [
    modifier({ id: 'healing_tempo_fire_rate', stat: 'fire_rate_pct', value: prop('BonusFireRate'), scope: 'bullet', condition: cid(K, 'healed'), citation: 'items' }),
  ],
  conditions: [
    toggle(K, 'healed', 'Healed recently (assumes inactive)', false),
  ],
  modelNotes:
    'Needs a heal, which is not a self-triggered action, so the default is off. The ally part is out of scope. Innate spirit resist is an automatic modifier.',
};
