/** Surge of Power (rev 204567): the imbued ability gets permanent spirit power; casting it gives fire rate. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, slotCond, toggle, wikiSource } from './batch8-kit.ts';

const SLOT = 'item.upgrade_magic_storm.slot';
const BUFF = 'item.upgrade_magic_storm.buff';

export const curation: Curation = {
  source: wikiSource('Surge_of_Power', 204567),
  damage: [],
  modifiers: [
    mod('imbued_spirit_power', 'spirit_power', prop('ImbuedTechPower'), {
      appliesTo: { kind: 'slot_condition', condition: SLOT },
      citation: 'spirit_power',
    }),
    // The page says the buff duration (the move speed duration prop) also covers the fire rate bonus.
    mod('fire_rate', 'fire_rate_pct', prop('FireRateBonus'), { scope: 'bullet', condition: BUFF }),
  ],
  conditions: [slotCond(SLOT, 'Imbued ability (slot)'), toggle(BUFF, 'Surge of Power buff active (after casting the imbued ability)', true)],
  modelNotes:
    'The spirit power is permanent on the imbued slot only (default slot 1). The fire rate bonus follows a cast of that ability, so it is on by default (self-triggered, PA4). ' +
    'The item cooldown and the move speed part are not damage and are not modelled.',
};
