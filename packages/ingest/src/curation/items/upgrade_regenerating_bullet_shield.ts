import type { Curation } from '../types.ts';
import { SELF_HEALTH_HIGH, modifier, prop, source } from './batch6-kit.ts';

/**
 * Battle Vest (upgrade_regenerating_bullet_shield), wiki page Battle_Vest rev 204414.
 * Your health above LifeThreshold: BaseAttackDamagePercent weapon damage % and BonusFireRate.
 */


export const curation: Curation = {
  source: source('Battle_Vest', 204414),
  damage: [],
  modifiers: [
    modifier({ id: 'battle_vest_weapon_damage', stat: 'weapon_damage_pct', value: prop('BaseAttackDamagePercent'), scope: 'weapon', condition: SELF_HEALTH_HIGH, citation: 'weapon_damage' }),
    modifier({ id: 'battle_vest_fire_rate', stat: 'fire_rate_pct', value: prop('BonusFireRate'), scope: 'bullet', condition: SELF_HEALTH_HIGH, citation: 'items' }),
  ],
  conditions: [
  ],
  modelNotes:
    'Uses the shared global.self_health_high toggle (default on): the tooltip is about your own health. The page has only rename trivia. Innate bullet resist is an automatic modifier.',
};
