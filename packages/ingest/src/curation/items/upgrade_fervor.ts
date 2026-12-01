import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Frenzy (upgrade_fervor), wiki page Frenzy rev 204459.
 * Toggle buff: FervorFireRate below LowHealthThreshold of your health (default off).
 */
const K = 'upgrade_fervor';

export const curation: Curation = {
  source: source('Frenzy', 204459),
  damage: [],
  modifiers: [
    modifier({ id: 'frenzy_fire_rate', stat: 'fire_rate_pct', value: prop('FervorFireRate'), scope: 'bullet', condition: cid(K, 'low_health'), citation: 'items' }),
  ],
  conditions: [
    toggle(K, 'low_health', 'Below the health threshold (assumes inactive)', false),
  ],
  modelNotes:
    'You need to be hurt by an enemy to reach the threshold, so the default is off. Innate fire rate, health and lifesteal are automatic modifiers; move speed and status resist are not damage.',
};
