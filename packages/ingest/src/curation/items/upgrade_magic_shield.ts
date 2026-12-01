import type { Curation } from '../types.ts';
import { SELF_HEALTH_HIGH, modifier, prop, source } from './batch6-kit.ts';

/**
 * Enchanter's Emblem (upgrade_magic_shield), wiki page Enchanter's_Emblem rev 204444.
 * Your health above LifeThreshold: TechPower flat spirit power and CooldownReduction ability cooldown %.
 */


export const curation: Curation = {
  source: source('Enchanter\'s_Emblem', 204444),
  damage: [],
  modifiers: [
    modifier({ id: 'emblem_spirit_power', stat: 'spirit_power', value: prop('TechPower'), scope: 'all', condition: SELF_HEALTH_HIGH, citation: 'spirit_power' }),
    modifier({ id: 'emblem_cooldown_reduction', stat: 'ability_cooldown_pct', value: prop('CooldownReduction'), scope: 'all', condition: SELF_HEALTH_HIGH, citation: 'spirit_power' }),
  ],
  conditions: [
  ],
  modelNotes:
    'Uses the shared global.self_health_high toggle (default on): the tooltip is about your own health. The page has only rename trivia. Innate spirit resist is an automatic modifier.',
};
