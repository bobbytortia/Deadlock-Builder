/** Duration Extender (rev 204438): the imbued ability gets a % longer duration. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, slotCond, wikiSource } from './batch8-kit.ts';

const SLOT = 'item.upgrade_arcane_extension.slot';

export const curation: Curation = {
  source: wikiSource('Duration_Extender', 204438),
  damage: [],
  modifiers: [
    mod('duration', 'ability_duration_pct', prop('BonusAbilityDurationPercent'), {
      appliesTo: { kind: 'slot_condition', condition: SLOT },
      citation: 'spirit_power',
    }),
  ],
  conditions: [slotCond(SLOT, 'Imbued ability (slot)')],
  modelNotes: 'The page has no notes beyond the infobox; the tooltip says the imbued ability lasts longer. Applies to the imbued slot only (default slot 1).',
};
