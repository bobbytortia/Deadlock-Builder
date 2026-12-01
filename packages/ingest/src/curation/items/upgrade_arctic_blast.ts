/**
 * Arctic Blast: active, one spirit hit when the expanding wave reaches the target (wiki page Arctic_Blast, rev 228956).
 * The freeze and slow do not change your damage and are not modelled.
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Arctic_Blast', url: 'https://deadlock.wiki/Arctic_Blast', revid: 228956 },
  damage: [
    {
      kind: 'instant',
      id: 'blast',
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
  modelNotes:
    'One spirit hit of Damage when the ice wave reaches the target. The freeze and slow are not modelled. NPCDamageMult applies to non-heroes only.',
};
