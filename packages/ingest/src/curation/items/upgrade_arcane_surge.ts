/** Arcane Surge (rev 204410): after a dash-jump, your next ability cast gets bonus spirit power and duration. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, slotCond, toggle, wikiSource } from './batch8-kit.ts';

const ON = 'item.upgrade_arcane_surge.dash_jumped';
const SLOT = 'item.upgrade_arcane_surge.slot';
const filter = { kind: 'slot_condition', condition: SLOT } as const;

export const curation: Curation = {
  source: wikiSource('Arcane_Surge', 204410),
  damage: [],
  modifiers: [
    // ASSUMPTION(A107): the buff is spent on one chosen ability slot per combo (default slot 1).
    mod('spirit_power', 'spirit_power', prop('SpiritPower'), { condition: ON, appliesTo: filter, citation: 'spirit_power', assumptions: ['A107'] }),
    mod('duration', 'ability_duration_pct', prop('BonusAbilityDurationPercent'), { condition: ON, appliesTo: filter, citation: 'spirit_power', assumptions: ['A107'] }),
  ],
  conditions: [
    toggle(ON, 'You dash-jumped before the cast (buff ready)', true),
    slotCond(SLOT, 'Ability that receives the buff (slot)'),
  ],
  modelNotes:
    'The spirit power and duration go to the first ability cast after a dash-jump and are snapshot on cast; items and passive abilities never receive them. ' +
    'The range bonus is not applied: its raw unit is unclear and it changes no damage number. Self-triggered, so the buff is on by default (PA4).',
};
