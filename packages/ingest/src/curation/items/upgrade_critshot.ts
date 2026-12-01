/**
 * Lucky Shot (upgrade_critshot). Wiki page "Lucky_Shot", revid 238850 (data/item-pages.json).
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Lucky_Shot', url: 'https://deadlock.wiki/Lucky_Shot', revid: 238850 },
  damage: [
    {
      kind: 'on_hit_proc',
      id: 'proc',
      label: 'Lucky bonus',
      damageType: 'bullet', // adds to the bullet's own damage: bullet resist applies
      trigger: 'bullet',
      amount: { const: 0 },
      // Page: bonus damage equals the bullet's damage after modifiers except the crit multiplier (A30: the weapon bullet hit).
      amountPctOfHit: { prop: 'CritDamagePercent' },
      procChancePct: { prop: 'ProcChance' },
      cooldown: null,
      extraTargets: null,
      condition: null,
      minTier: 0,
      citation: 'weapon_damage',
      assumptions: ['A11', 'A30'],
      approximate: true,
      falloff: true, // it is part of the bullet
      canCrit: false, // page / tooltip: the bonus cannot crit
      critBonusPct: null,
      additiveAmpsApply: true,
    },
  ],
  modifiers: [],
  conditions: [],
  modelNotes:
    'Each bullet has a chance to deal a bonus equal to its own damage after modifiers (before the crit multiplier); the bonus cannot crit. On average this multiplies weapon DPS by 1.25, as the page says. Expected-value rate (A11).',
};
