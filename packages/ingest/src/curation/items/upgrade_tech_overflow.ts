import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Spiritual Overflow (upgrade_tech_overflow), wiki page Spiritual_Overflow rev 204558.
 * Toggle buff: BonusFireRate and BonusSpirit flat spirit power while Overflowing (default on).
 */
const K = 'upgrade_tech_overflow';

export const curation: Curation = {
  source: source('Spiritual_Overflow', 204558),
  damage: [],
  modifiers: [
    // ASSUMPTION(A67)
    modifier({ id: 'overflow_fire_rate', stat: 'fire_rate_pct', value: prop('BonusFireRate'), scope: 'bullet', condition: cid(K, 'overflowing'), citation: 'items', assumptions: ['A67'] }),
    // ASSUMPTION(A67)
    modifier({ id: 'overflow_spirit_power', stat: 'spirit_power', value: prop('BonusSpirit'), scope: 'all', condition: cid(K, 'overflowing'), citation: 'spirit_power', assumptions: ['A67'] }),
  ],
  conditions: [
    toggle(K, 'overflowing', 'Overflowing (assumes active)', true),
  ],
  modelNotes:
    'Your own shots fill the build-up, so the buff is on by default; the time to fill it is ignored (A67). Build-up differs per hero, falls off with range, counts a melee as one shot and does not re-trigger while active (page); AbilityDuration stays in the props. The innate spirit power, health, duration and lifesteal are automatic modifiers.',
};
