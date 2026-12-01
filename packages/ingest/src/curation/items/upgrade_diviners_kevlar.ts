/** Diviner's Kevlar (rev 214655): casting your ultimate gives a barrier and spirit power; innate ultimate cooldown reduction. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, toggle, wikiSource } from './batch8-kit.ts';

const AFTER_ULT = 'item.upgrade_diviners_kevlar.after_ult';

export const curation: Curation = {
  source: wikiSource("Diviner's_Kevlar", 214655),
  damage: [],
  modifiers: [
    mod('ultimate_cooldown', 'ability_cooldown_pct', prop('UltimateCooldownReduction'), { appliesTo: { kind: 'ultimate' } }),
    // The ruling: the buff comes after the ultimate is cast, so only that ultimate's own cast leaves it out; it stays build-wide
    // (shown spirit power, items, spirit-scaled weapons) otherwise.
    { ...mod('spirit_power', 'spirit_power', prop('TechPower'), { condition: AFTER_ULT, citation: 'spirit_power' }), exceptUltimate: true },
  ],
  conditions: [toggle(AFTER_ULT, 'Spirit power buff active (after casting your ultimate)', true)],
  modelNotes:
    'Innate ultimate cooldown reduction applies to the ultimate slot only. The spirit power is flat and independent of the barrier. ' +
    'It is self-triggered, so on by default (PA4). It does not apply to the ultimate that triggers it: the buff stays global (shown spirit power, items, weapon) but the ultimate\'s own resolution leaves it out (exceptUltimate). ' +
    'The barrier is not modelled.',
};
