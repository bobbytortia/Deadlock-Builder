/**
 * Express Shot (upgrade_express_shot). Wiki page "Express_Shot", revid 204451 (data/item-pages.json).
 * Gate ruling 4 (docs/item-effects.md): one empowered bullet per cooldown, its bonus adds to weapon damage % (A1 family),
 * it can't crit, approximate.
 */
import type { Curation } from '../types.ts';

// ASSUMPTION(A40): the proc adds ONE extra bullet per cooldown worth a normal hit plus ProcBaseAttackDamagePercent% of base
// bullet damage (additive with weapon damage %, A1 style). The first bullet's own bonus on burst weapons, the page's
// per-hero table and the alt-fire value (ProcBaseAttackDamagePercentAltFire) are not modelled: procs follow the primary weapon.
const common = {
  damageType: 'bullet' as const,
  trigger: 'bullet' as const,
  procChancePct: null,
  cooldown: { prop: 'AbilityCooldown' },
  extraTargets: null,
  condition: null,
  minTier: 0,
  citation: 'items' as const,
  assumptions: ['A11', 'A40'],
  approximate: true,
  falloff: true, // a bullet: weapon falloff applies
  canCrit: false, // page: neither shot can crit
  critBonusPct: null,
  additiveAmpsApply: true,
};

export const curation: Curation = {
  source: { page: 'Express_Shot', url: 'https://deadlock.wiki/Express_Shot', revid: 204451 },
  damage: [
    {
      ...common,
      kind: 'on_hit_proc',
      id: 'proc',
      label: 'Extra bullet (normal damage)',
      amount: { const: 0 },
      amountPctOfHit: { const: 100 }, // a full copy of the triggering bullet (after weapon damage % and amps)
      amountPctOf: 'hit',
    },
    {
      ...common,
      kind: 'on_hit_proc',
      id: 'bonus',
      label: 'Extra bullet (Express Shot bonus)',
      amount: { const: 0 },
      amountPctOfHit: { prop: 'ProcBaseAttackDamagePercent' },
      amountPctOf: 'base_bullet', // adds with weapon damage %: bonus is % of base bullet damage, not of the buffed hit
    },
  ],
  modifiers: [],
  conditions: [],
  modelNotes:
    'Every cooldown the next attack fires twice; modelled as one extra bullet worth a normal hit plus ProcBaseAttackDamagePercent of base bullet damage (additive with weapon damage %, as ruled), no crit. Approximate (A40): burst weapons (only the first bullet of the first burst gets the bonus), the extra ammo cost and the alt-fire bonus (ProcBaseAttackDamagePercentAltFire, used by Shiv/Viscous/Yamato alt fire and Kinetic Carbine) are not modelled because procs follow the primary weapon.',
};
