/**
 * Silence Wave: active, one spirit hit on impact (wiki page Silence_Wave, rev 221881).
 * The silence does not change your damage and is not modelled.
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Silence_Wave', url: 'https://deadlock.wiki/Silence_Wave', revid: 221881 },
  damage: [
    {
      kind: 'instant',
      id: 'wave',
      label: 'Damage',
      condition: null,
      minTier: 0,
      citation: 'items',
      assumptions: [],
      approximate: false,
      damageType: 'spirit',
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
      amount: { prop: 'Damage' },
      hits: { const: 1 },
    },
  ],
  modifiers: [],
  conditions: [],
  modelNotes: 'One spirit hit of Damage on impact. The silence is not modelled, and CooldownOnMiss is not used.',
};
