/** Transcendent Cooldown (rev 204572): a % cooldown reduction for abilities and for items. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, wikiSource } from './batch8-kit.ts';

export const curation: Curation = {
  source: wikiSource('Transcendent_Cooldown', 204572),
  damage: [],
  modifiers: [
    mod('ability_cooldown', 'ability_cooldown_pct', prop('CooldownReduction')),
    mod('item_cooldown', 'item_cooldown_pct', prop('ItemCooldownReduction')),
  ],
  conditions: [],
  modelNotes:
    'Both values are percentages. The item cooldown cut applies to passive and active item cooldowns but not to charge-up items (those with a charge-up time), as the page says (M18).',
};
