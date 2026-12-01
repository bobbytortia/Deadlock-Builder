import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Blood Tribute (upgrade_blood_tribute), wiki page Blood_Tribute rev 204419.
 * Toggle buff: BonusFireRate while the item is toggled on (default on).
 */
const K = 'upgrade_blood_tribute';

export const curation: Curation = {
  source: source('Blood_Tribute', 204419),
  damage: [],
  modifiers: [
    modifier({ id: 'blood_tribute_fire_rate', stat: 'fire_rate_pct', value: prop('BonusFireRate'), scope: 'bullet', condition: cid(K, 'buff'), citation: 'items' }),
  ],
  conditions: [
    toggle(K, 'buff', 'Blood Tribute toggled on (drains your health)', true),
  ],
  modelNotes:
    'A free toggle with no cooldown or duration (page), so on by default. The health drain cannot kill the user and is not part of your outgoing damage, so HealthDrainedPerSecond is not modelled. Innate spirit resist is an automatic modifier.',
};
