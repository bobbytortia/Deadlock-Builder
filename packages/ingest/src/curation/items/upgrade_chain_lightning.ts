/**
 * Tesla Bullets (upgrade_chain_lightning). Wiki page "Tesla_Bullets", revid 245434 (data/item-pages.json).
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Tesla_Bullets', url: 'https://deadlock.wiki/Tesla_Bullets', revid: 245434 },
  damage: [
    {
      kind: 'on_hit_proc',
      id: 'proc',
      label: 'Shock',
      damageType: 'spirit', // page: shock damage is spirit damage, reduced by spirit resist
      trigger: 'bullet',
      amount: { prop: 'DamagePerChain' },
      procChancePct: { prop: 'ProcChance' },
      cooldown: { prop: 'ProcCooldown' },
      // ASSUMPTION(A41): ChainCount (Lang "Max Jumps") is the most extra targets the shock jumps to; each jump deals the
      // same as the first hit (BonusPerChain equals DamagePerChain in the data today).
      extraTargets: { prop: 'ChainCount' },
      rateModel: 'page_chain', // page: procs/s = fire rate / floor(fire rate x cooldown + 1 / chance)
      condition: null,
      minTier: 0,
      citation: 'items',
      assumptions: ['A41'],
      approximate: true,
      falloff: true, // page: shock damage is reduced by falloff
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
    },
  ],
  modifiers: [],
  conditions: [],
  modelNotes:
    'Bullets shock the target; the proc rate follows the page formula (fire rate / floor(fire rate x ProcCooldown + 1 / chance)), not the generic expected value. Spirit damage with falloff. ChainCount is read as the most extra targets (A41) and each jump as BonusPerChain, which equals DamagePerChain today; jumps are reported separately from main-target damage.',
};
