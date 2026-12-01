import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Vampiric Burst (upgrade_surging_power), wiki page Vampiric_Burst rev 204576.
 * Toggle buff: ActiveBonusFireRate while the active is running (default on).
 */
const K = 'upgrade_surging_power';

export const curation: Curation = {
  source: source('Vampiric_Burst', 204576),
  damage: [],
  modifiers: [
    modifier({ id: 'vampiric_burst_fire_rate', stat: 'fire_rate_pct', value: prop('ActiveBonusFireRate'), scope: 'bullet', condition: cid(K, 'active'), citation: 'items' }),
  ],
  conditions: [
    toggle(K, 'active', 'Vampiric Burst active (assumes active)', true),
  ],
  modelNotes:
    'The extra ammo (ActiveReloadPercent) is not modelled. Using it mid-reload stops the reload and does not trigger Active Reload (page). Lifesteal is not damage. Innate weapon damage %, resist, health and lifesteal are automatic modifiers.',
};
