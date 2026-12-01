/** Rapid Recharge (rev 204521): +2 charges (innate), flat spirit power and cooldown reduction for charged abilities. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, wikiSource } from './batch8-kit.ts';

const charged = { kind: 'charged' } as const;

export const curation: Curation = {
  source: wikiSource('Rapid_Recharge', 204521),
  damage: [],
  modifiers: [
    mod('charged_spirit_power', 'spirit_power', prop('BonusSpiritForChargedAbilities'), { appliesTo: charged, citation: 'spirit_power' }),
    mod('charged_cooldown', 'ability_cooldown_pct', prop('CooldownReductionOnChargedAbilities'), { appliesTo: charged, citation: 'spirit_power' }),
  ],
  conditions: [],
  modelNotes:
    'The extra charges are applied automatically as an innate stat. The spirit power (flat) and cooldown reduction (percent) apply only to abilities that already have charges. ' +
    'CooldownBetweenChargeReduction (faster time between charges) affects only the gap between charges, which the engine does not use, so it is not applied.',
};
