/**
 * Focus Lens: the active silences a target. Modelled by the Task 10 gate ruling as a toggle that, while on, gives a
 * +PercentDamage post-mitigation amp on all your damage plus the spirit-resist reduction (wiki page Focus_Lens,
 * rev 221882; Damage Amplification rev 246656, "Post-Mitigation Amplifiers"). Not an echo. The innate fire rate is
 * already an automatic modifier.
 */
import type { Curation } from '../types.ts';

const ON = 'item.upgrade_focus_lens.active';

export const curation: Curation = {
  source: { page: 'Focus_Lens', url: 'https://deadlock.wiki/Focus_Lens', revid: 221882 },
  damage: [],
  modifiers: [
    {
      id: 'lens_amp',
      condition: ON,
      minTier: 0,
      citation: 'damage_amplification',
      // ASSUMPTION(A22): the pre-2026-11-26 amp model; the amp multiplies with other multiplicative amps.
      assumptions: ['A22'],
      approximate: true,
      stat: 'amp_multiplicative',
      target: 'enemy',
      value: { prop: 'PercentDamage' },
      scope: 'all',
    },
    {
      id: 'lens_spirit_shred',
      condition: ON,
      minTier: 0,
      citation: 'damage_resistance',
      assumptions: [],
      approximate: false,
      stat: 'spirit_resist_shred',
      target: 'enemy',
      value: { prop: 'MagicResistReduction' },
      scope: 'spirit',
    },
  ],
  conditions: [{ kind: 'toggle', id: ON, label: 'Focus Lens active (target silenced)', default: false }],
  modelNotes:
    'By ruling, not an echo: while the toggle is on (default off) the target takes PercentDamage more damage from all your damage as a multiplicative amp (A22), and its spirit resist is reduced by MagicResistReduction. The spirit power reduction on the target is not modelled.',
};
