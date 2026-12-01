import type { Curation } from '../types.ts';
import { SELF_HEALTH_HIGH, modifier, prop, source } from './batch6-kit.ts';

/**
 * Hollow Point (upgrade_hollow_point_rounds), wiki page Hollow_Point rev 204474.
 * Your health above LifeThreshold: BaseAttackDamagePercent weapon damage % and BulletArmorReduction bullet resist shred.
 */


export const curation: Curation = {
  source: source('Hollow_Point', 204474),
  damage: [],
  modifiers: [
    modifier({ id: 'hollow_point_weapon_damage', stat: 'weapon_damage_pct', value: prop('BaseAttackDamagePercent'), scope: 'weapon', condition: SELF_HEALTH_HIGH, citation: 'weapon_damage' }),
    modifier({ id: 'hollow_point_shred', stat: 'bullet_resist_shred', value: prop('BulletArmorReduction'), scope: 'weapon', condition: SELF_HEALTH_HIGH, citation: 'damage_resistance', target: 'enemy' }),
  ],
  conditions: [
  ],
  modelNotes:
    'The tooltip conditions on your own health, not the target\'s, so both effects use the shared global.self_health_high toggle (default on), as the tooltip groups them. The data stores the reduction as -10; shred strength is its absolute value (M8). The page has only a rename note. Innate health is an automatic modifier.',
};
