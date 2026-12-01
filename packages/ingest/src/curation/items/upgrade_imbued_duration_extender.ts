/** Superior Duration (rev 204563): a % longer duration for abilities and items. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, wikiSource } from './batch8-kit.ts';

export const curation: Curation = {
  source: wikiSource('Superior_Duration', 204563),
  damage: [],
  modifiers: [mod('duration', 'ability_duration_pct', prop('BonusAbilityDurationPercent'), { citation: 'spirit_power' })],
  conditions: [],
  modelNotes:
    'Ability duration lengthens ability, item, buff and debuff durations (item damage profiles are scaled by the engine, M29), ' +
    'except heals that restore a fixed amount.',
};
