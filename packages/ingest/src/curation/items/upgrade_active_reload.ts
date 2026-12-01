import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Active Reload (upgrade_active_reload), wiki page Active_Reload rev 204409.
 * Toggle buff: BonusFireRate after a well-timed reload (default on).
 */
const K = 'upgrade_active_reload';

export const curation: Curation = {
  source: source('Active_Reload', 204409),
  damage: [],
  modifiers: [
    modifier({ id: 'active_reload_fire_rate', stat: 'fire_rate_pct', value: prop('BonusFireRate'), scope: 'bullet', condition: cid(K, 'buff'), citation: 'items' }),
  ],
  conditions: [
    toggle(K, 'buff', 'Active Reload buff (assumes active)', true),
  ],
  modelNotes:
    'Self-triggered by reloading, so on by default. Duration (AbilityDuration) and cooldown (AbilityCooldown) stay in the props for an uptime model. The item only goes on cooldown once the effect triggers (page). Lifesteal and move speed are not damage; innate clip size is an automatic modifier.',
};
