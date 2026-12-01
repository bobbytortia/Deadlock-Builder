/**
 * Mystic Shot (upgrade_crackshot). Wiki page "Mystic_Shot", revid 204504 (data/item-pages.json).
 * Every `{ prop }` below is a prop of the item in Data:ItemData.
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Mystic_Shot', url: 'https://deadlock.wiki/Mystic_Shot', revid: 204504 },
  damage: [
    {
      kind: 'on_hit_proc',
      id: 'proc',
      label: 'Mystic bullet',
      damageType: 'spirit',
      trigger: 'bullet',
      // Page: the extra bullet is created when you fire, deals spirit damage, and cannot crit.
      amount: { prop: 'ProcBonusMagicDamage' },
      procChancePct: { prop: 'ProcChance' },
      // The tooltip's 8 s cooldown is AbilityCooldown; ProcCooldown (1 s) is not used.
      cooldown: { prop: 'AbilityCooldown' },
      extraTargets: null,
      condition: null,
      minTier: 0,
      citation: 'items',
      assumptions: ['A11'],
      approximate: true,
      falloff: false, // PA7: no page says the extra bullet falls off with distance
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
    },
  ],
  modifiers: [],
  conditions: [],
  modelNotes:
    'Every cooldown the next shot fires an extra spirit bullet; the cooldown starts even if it misses. No falloff (the page does not say it falls off) and it cannot crit. Rate is the expected-value model (A11); the 1 s ProcCooldown is not used.',
};
