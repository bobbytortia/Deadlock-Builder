/**
 * Phantom Strike: active, teleport to an enemy and slam them for one spirit hit (wiki page Phantom_Strike, rev 214637).
 * The slow and disarm do not change your damage and are not modelled. The innate weapon damage and spirit power are
 * the automatic innate modifiers.
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Phantom_Strike', url: 'https://deadlock.wiki/Phantom_Strike', revid: 214637 },
  damage: [
    {
      kind: 'instant',
      id: 'slam',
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
      amount: { prop: 'ImpactDamage' },
      hits: { const: 1 },
    },
  ],
  modifiers: [],
  conditions: [],
  modelNotes:
    'One spirit hit of ImpactDamage when the teleport lands. The slow and disarm are not modelled. The page only describes the cast delay and teleport, which are ignored (A13).',
};
