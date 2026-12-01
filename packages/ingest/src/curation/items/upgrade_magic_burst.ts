/**
 * Mystic Burst (upgrade_magic_burst). Wiki page "Mystic_Burst", revid 218807 (data/item-pages.json).
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Mystic_Burst', url: 'https://deadlock.wiki/Mystic_Burst', revid: 218807 },
  damage: [
    {
      kind: 'on_hit_proc',
      id: 'proc',
      label: 'Mystic Burst',
      damageType: 'spirit',
      trigger: 'ability_damage',
      amount: { prop: 'Damage' },
      procChancePct: null,
      cooldown: { prop: 'AbilityCooldown' }, // the 14 s charge-up: once per combo (A25); charge-up items skip item cooldown %
      extraTargets: null,
      // Page: the threshold compares the hit's base damage; only spirit ability damage triggers it (A25).
      minTriggerDamage: { prop: 'MinimumDamage' },
      condition: null,
      minTier: 0,
      citation: 'items',
      assumptions: ['A25'],
      approximate: true,
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
    },
  ],
  modifiers: [],
  conditions: [],
  modelNotes:
    'Charges up (14 s, not cut by cooldown reduction); the next spirit ability hit of at least MinimumDamage adds flat spirit damage, dealt after the hit. One proc per charge-up per combo (A25). The page says it procs on every hero a cast hits; the calculator has one target.',
};
