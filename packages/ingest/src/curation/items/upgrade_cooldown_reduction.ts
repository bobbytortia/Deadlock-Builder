/** Superior Cooldown (rev 204560): a % cooldown reduction for your abilities. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, wikiSource } from './batch8-kit.ts';

export const curation: Curation = {
  source: wikiSource('Superior_Cooldown', 204560),
  damage: [],
  modifiers: [mod('cooldown', 'ability_cooldown_pct', prop('CooldownReduction'))],
  conditions: [],
  modelNotes: 'The value is a percentage (not seconds). The page says it also applies to cooldowns already running; the calculator only uses the steady-state cooldown.',
};
