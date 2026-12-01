/**
 * Stalker (upgrade_weapon_backstabber). Wiki page "Stalker", revid 204557 (data/item-pages.json).
 */
import type { Curation } from '../types.ts';

const ID = 'item.upgrade_weapon_backstabber.close_range';

export const curation: Curation = {
  source: { page: 'Stalker', url: 'https://deadlock.wiki/Stalker', revid: 204557 },
  damage: [
    {
      // The trigger itself deals nothing: dealing weapon damage at close range opens the wound (the DoT below).
      kind: 'on_hit_proc',
      id: 'proc',
      label: 'Wound opens',
      damageType: 'spirit',
      trigger: 'bullet',
      amount: { const: 0 },
      procChancePct: null,
      cooldown: { prop: 'AbilityCooldown' },
      extraTargets: null,
      onTrigger: ['wound'],
      condition: ID,
      minTier: 0,
      citation: 'items',
      assumptions: ['A11', 'A43'],
      approximate: true,
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
    },
    {
      kind: 'dot',
      id: 'wound',
      label: 'Wound',
      damageType: 'spirit',
      dps: { prop: 'DPS' },
      duration: { prop: 'AbilityDuration' }, // the wound lasts AbilityDuration (5 s); DebuffDuration (also 5 s) is the shred's
      tickInterval: { prop: 'TickRate' },
      condition: ID,
      minTier: 0,
      citation: 'items',
      assumptions: ['A43'],
      approximate: true,
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
    },
  ],
  modifiers: [
    {
      // Wounded enemies have reduced bullet resist. PA3: a debuff your bullets keep applying is on while the wound can open.
      id: 'wound_bullet_resist',
      stat: 'bullet_resist_shred',
      target: 'enemy',
      value: { prop: 'BulletResistReduction' },
      scope: 'weapon',
      condition: ID,
      minTier: 0,
      citation: 'damage_resistance',
      assumptions: ['A43'],
      approximate: true,
    },
  ],
  conditions: [
    {
      kind: 'context',
      id: ID,
      label: 'Target within Stalker\'s close range',
      source: 'distance',
      op: 'lte', // PA2: inclusive at the boundary
      threshold: { prop: 'ProcRadius' },
    },
  ],
  modelNotes:
    'Needs the target within ProcRadius (inclusive); then once per cooldown a wound opens: spirit DPS for AbilityDuration plus a bullet-resist reduction. ASSUMPTION(A43): the page says close range grows with Ability Range, but the context threshold is resolved without ability stats, so ProcRadius is used unscaled. The move-speed bonus and reveal are not damage.',
};
// ASSUMPTION(A43): ProcRadius is not scaled by ability range (context thresholds resolve without ability stats, M14).
