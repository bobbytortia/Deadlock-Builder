import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Heroic Aura (upgrade_dps_aura), wiki page Heroic_Aura rev 205023.
 * Toggle buff: BonusFireRate for a few seconds after the active (default on).
 */
const K = 'upgrade_dps_aura';

export const curation: Curation = {
  source: source('Heroic_Aura', 205023),
  damage: [],
  modifiers: [
    modifier({ id: 'heroic_aura_fire_rate', stat: 'fire_rate_pct', value: prop('BonusFireRate'), scope: 'bullet', condition: cid(K, 'buff'), citation: 'items' }),
  ],
  conditions: [
    toggle(K, 'buff', 'Heroic Aura active (assumes active)', true),
  ],
  modelNotes:
    'The ally and turret effects are out of scope; several copies do not stack (page). Duration and cooldown stay in the props.',
};
