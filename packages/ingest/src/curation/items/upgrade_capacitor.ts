/**
 * Capacitor (upgrade_capacitor). Wiki page "Capacitor", revid 241876 (data/item-pages.json).
 * Owning Capacitor does not add Tesla Bullets' effect: every value here is Capacitor's own prop.
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Capacitor', url: 'https://deadlock.wiki/Capacitor', revid: 241876 },
  damage: [
    {
      kind: 'on_hit_proc',
      id: 'proc',
      label: 'Shock',
      damageType: 'spirit',
      trigger: 'bullet',
      amount: { prop: 'DamagePerChain' },
      procChancePct: { prop: 'ProcChance' },
      cooldown: { prop: 'ProcCooldown' },
      extraTargets: { prop: 'ChainCount' }, // ASSUMPTION(A41): most extra targets; each jump deals BonusPerChain (= DamagePerChain)
      rateModel: 'page_chain',
      condition: null,
      minTier: 0,
      citation: 'items',
      assumptions: ['A41'],
      approximate: true,
      falloff: true,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
    },
    {
      kind: 'instant',
      id: 'active',
      label: 'Capacitor projectile',
      damageType: 'spirit',
      amount: { prop: 'Damage' },
      hits: { const: 1 },
      condition: null,
      minTier: 0,
      citation: 'items',
      assumptions: [],
      approximate: false,
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
    },
  ],
  modifiers: [],
  conditions: [],
  modelNotes:
    'Tesla-style passive shocks on the page rate formula (A41 for the jump count) plus an active projectile of flat spirit damage, counted once in the combo. The slow, stamina lock and movement silence are not damage. The innate fire rate is an automatic modifier.',
};
