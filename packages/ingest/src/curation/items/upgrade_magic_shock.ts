/**
 * Tankbuster (upgrade_magic_shock). Wiki page "Tankbuster", revid 218884 (data/item-pages.json).
 * Owning it does not add Mystic Burst's effect: every value is Tankbuster's own prop.
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Tankbuster', url: 'https://deadlock.wiki/Tankbuster', revid: 218884 },
  damage: [
    {
      kind: 'on_hit_proc',
      id: 'proc',
      label: 'Tankbuster',
      damageType: 'spirit',
      trigger: 'ability_damage',
      amount: { prop: 'Damage' },
      procChancePct: null,
      // The charge-up (14 s) is the proc cadence. ReProcLockoutTime (5 s) is shorter, so it never binds: once per combo (A25).
      cooldown: { prop: 'AbilityCooldown' },
      extraTargets: null,
      minTriggerDamage: { prop: 'MinimumDamage' },
      onTrigger: ['current_health'],
      condition: null,
      minTier: 0,
      citation: 'items',
      assumptions: ['A25'],
      approximate: true,
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
      ignoresResist: true, // tooltip: ignores spirit resistance
    },
    {
      // % of the target's current health, taken after the triggering hit (afterTrigger). Modelled as one tick of one second.
      kind: 'percent_health',
      id: 'current_health',
      label: 'Current health damage',
      damageType: 'spirit',
      percentPerSecond: { prop: 'CurrentHealthDamage' },
      of: 'current',
      duration: { const: 1 },
      tickInterval: { const: 1 }, // one tick; stays one tick even with duration % bonuses below +100%
      condition: null,
      minTier: 0,
      citation: 'items',
      afterTrigger: true, // M33: the % is of the health left after the triggering hit
      assumptions: ['A5'],
      approximate: true,
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
      ignoresResist: true,
    },
  ],
  modifiers: [],
  conditions: [],
  modelNotes:
    'Charges up (14 s, not cut by cooldown reduction); the next spirit ability hit of at least MinimumDamage (counting amps, not positive resist) adds flat spirit damage plus a % of the target\'s current health, both ignoring spirit resist. Once per combo (A25); the 5 s ReProcLockoutTime is shorter than the 14 s charge-up, so the charge-up sets how often it can fire. The % is taken of the health left after the triggering hit (M33): current health minus the final damage of the ability hit that triggers it. Procs on every hero a cast hits; one target here.',
};
