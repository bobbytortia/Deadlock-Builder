/**
 * Armor Piercer (upgrade_aprounds). Wiki page "Armor_Piercer", revid 204412 (data/item-pages.json).
 * E22 (Task 10 ruling): see docs/mechanics.md M32 and A27.
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Armor_Piercer', url: 'https://deadlock.wiki/Armor_Piercer', revid: 204412 },
  damage: [],
  modifiers: [
    {
      // The engine reads only `resistIgnoreChance`; stat, value and scope carry no effect (M32).
      id: 'resist_ignore',
      stat: 'bullet_resist_shred',
      target: 'enemy',
      value: { const: 0 },
      scope: 'bullet',
      resistIgnoreChance: { prop: 'ProcChance' },
      condition: null,
      minTier: 0,
      citation: 'damage_resistance',
      assumptions: ['A27'],
      approximate: true,
    },
  ],
  conditions: [],
  modelNotes:
    'Each bullet has a chance to ignore the target\'s bullet resist; when it does, every bullet-resist reduction is added instead of combined (page). The calculator reports the expected value at ProcChance (A27) on all bullet damage. Bypassing evasion and barriers is not damage. The innate bullet speed and weapon damage % are automatic modifiers.',
};
