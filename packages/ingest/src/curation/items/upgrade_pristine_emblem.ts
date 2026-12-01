import type { Curation } from '../types.ts';
import { cid, context, modifier, prop, source } from './batch6-kit.ts';

/**
 * Opening Rounds (upgrade_pristine_emblem), wiki page Opening_Rounds rev 204512.
 * Context: bonus weapon damage % against targets strictly above EnemyLifeThreshold health (target health, not first bullets).
 */
const K = 'upgrade_pristine_emblem';

export const curation: Curation = {
  source: source('Opening_Rounds', 204512),
  damage: [],
  modifiers: [
    modifier({ id: 'opening_rounds_weapon_damage', stat: 'weapon_damage_pct', value: prop('BaseAttackDamagePercentBonus'), scope: 'weapon', condition: cid(K, 'target_healthy'), citation: 'weapon_damage' }),
  ],
  conditions: [
    context(K, 'target_healthy', 'Target above the health threshold', 'targetHealthPct', 'gt', prop('EnemyLifeThreshold')),
  ],
  modelNotes:
    'Target-health context condition with a strict greater-than (tooltip wording "above"): off at exactly the threshold and at 0%, on at the default 100%. The innate BaseAttackDamagePercent (8) is already an automatic modifier; only the bonus prop is added here.',
};
