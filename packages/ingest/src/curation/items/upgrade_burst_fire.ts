import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Burst Fire (upgrade_burst_fire), wiki page Burst_Fire rev 204423.
 * Toggle buff: ActivatedFireRate after a bullet hits a hero (default on); the innate BonusFireRate is already a modifier.
 */
const K = 'upgrade_burst_fire';

export const curation: Curation = {
  source: source('Burst_Fire', 204423),
  damage: [],
  modifiers: [
    modifier({ id: 'burst_fire_fire_rate', stat: 'fire_rate_pct', value: prop('ActivatedFireRate'), scope: 'bullet', condition: cid(K, 'buff'), citation: 'items' }),
  ],
  conditions: [
    toggle(K, 'buff', 'Burst Fire buff (assumes active)', true),
  ],
  modelNotes:
    'Your own bullet triggers it, so on by default. The tooltip marks ActivatedFireRate as a percent. Duration and cooldown stay in the props; move speed is not damage.',
};
