/** Compress Cooldown (rev 204429): the imbued ability gets a % cooldown reduction. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, slotCond, wikiSource } from './batch8-kit.ts';

const SLOT = 'item.upgrade_magic_tempo.slot';

export const curation: Curation = {
  source: wikiSource('Compress_Cooldown', 204429),
  damage: [],
  modifiers: [
    mod('cooldown', 'ability_cooldown_pct', prop('CooldownReduction'), {
      appliesTo: { kind: 'slot_condition', condition: SLOT },
      citation: 'spirit_power',
    }),
  ],
  conditions: [slotCond(SLOT, 'Imbued ability (slot)')],
  modelNotes:
    'The value is a percentage (not seconds) and applies to the imbued slot only (default slot 1). ' +
    'Imbued on a copy ability, it does not shorten copied ultimates, only the ability\'s own cooldown.',
};
