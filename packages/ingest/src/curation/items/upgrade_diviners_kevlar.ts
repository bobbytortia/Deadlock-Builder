/** Diviner's Kevlar (rev 214655): casting your ultimate gives a barrier and spirit power; innate ultimate cooldown reduction. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, toggle, wikiSource } from './batch8-kit.ts';

const AFTER_ULT = 'item.upgrade_diviners_kevlar.after_ult';

export const curation: Curation = {
  source: wikiSource("Diviner's_Kevlar", 214655),
  damage: [],
  modifiers: [
    mod('ultimate_cooldown', 'ability_cooldown_pct', prop('UltimateCooldownReduction'), { appliesTo: { kind: 'ultimate' } }),
    // ASSUMPTION(A104): the buff counts for every ability while on; the engine cannot leave out the ultimate's own cast.
    mod('spirit_power', 'spirit_power', prop('TechPower'), { condition: AFTER_ULT, citation: 'spirit_power', assumptions: ['A104'] }),
  ],
  conditions: [toggle(AFTER_ULT, 'Spirit power buff active (after casting your ultimate)', true)],
  modelNotes:
    'Innate ultimate cooldown reduction applies to the ultimate slot only. The spirit power is flat and independent of the barrier. ' +
    'It is self-triggered, so on by default (PA4). The ruling was that it does not apply to the ultimate that triggers it; the engine has no way to exclude one slot, ' +
    'so the ultimate also gets it while the toggle is on (A104). Turn the toggle off to see the ultimate without it. The barrier is not modelled.',
};
