/**
 * Ricochet (upgrade_ricochet). Wiki page "Ricochet", revid 241902 (data/item-pages.json).
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Ricochet', url: 'https://deadlock.wiki/Ricochet', revid: 241902 },
  damage: [
    {
      kind: 'on_hit_proc',
      id: 'proc',
      label: 'Ricochet bounce',
      damageType: 'bullet',
      trigger: 'bullet',
      amount: { const: 0 },
      amountPctOfHit: { prop: 'RicochetDamagePercent' },
      procChancePct: null,
      cooldown: null,
      // ASSUMPTION(A44): every bullet bounces to the full RicochetTargets, each bounce is a non-headshot copy at the main
      // hit's distance falloff. The main target takes nothing extra.
      extraTargets: { prop: 'RicochetTargets' },
      extraTargetsOnly: true,
      condition: null,
      minTier: 0,
      citation: 'items',
      assumptions: ['A11', 'A30', 'A44'],
      approximate: true,
      falloff: true,
      canCrit: false, // page: ricocheted bullets cannot headshot
      critBonusPct: null,
      additiveAmpsApply: true,
    },
  ],
  modifiers: [],
  conditions: [],
  modelNotes:
    'Bullets bounce to nearby enemies for a % of the original damage; the main target is unchanged, so the damage is only in the extra-target row (not in procDps or the combo). Bounces cannot headshot, so the non-crit hit is used (A44). The page says internal cooldowns stop other bullet procs from triggering twice off bounces; that is not modelled.',
};
