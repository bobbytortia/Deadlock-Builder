/**
 * Cold Front: active, one spirit hit when the expanding wave reaches the target (wiki page Cold_Front, rev 228955).
 * The slow does not change your damage and is not modelled. Values come from the item's props.
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Cold_Front', url: 'https://deadlock.wiki/Cold_Front', revid: 228955 },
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
  modelNotes:
    'One spirit hit of Damage when the ice wave reaches the target (page: the damage lands on contact). The slow is not modelled. NPCDamageMult applies to non-heroes only.',
};
