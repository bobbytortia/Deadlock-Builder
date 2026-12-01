/**
 * Siphon Bullets (upgrade_siphon_bullets). Wiki page "Siphon_Bullets", revid 246734 (data/item-pages.json).
 * E21: a % of the target's max health per proc, ignoring resist and amps, with falloff.
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Siphon_Bullets', url: 'https://deadlock.wiki/Siphon_Bullets', revid: 246734 },
  damage: [
    {
      kind: 'on_hit_proc',
      id: 'proc',
      label: 'Siphon proc',
      damageType: 'pure',
      trigger: 'bullet',
      amount: { const: 0 }, // the damage is the nested percent-of-max-health row
      procChancePct: null,
      cooldown: { prop: 'ProcCooldown' }, // an item cooldown (page: affected by item cooldown reduction)
      extraTargets: null,
      onTrigger: ['steal'],
      condition: null,
      minTier: 0,
      citation: 'items',
      assumptions: ['A11', 'A45'],
      approximate: true,
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: false,
    },
    {
      kind: 'percent_health',
      id: 'steal',
      label: 'Max health damage',
      // Page: the damage cannot be changed by bullet resist, spirit resist or any amp, but it falls off with distance.
      damageType: 'pure',
      // ASSUMPTION(A45): HealthStealPctHero is the % of the target's original max health per proc; the max-health
      // reduction from earlier procs is not tracked (the page says repeated procs decay).
      percentPerSecond: { prop: 'HealthStealPctHero' },
      of: 'max',
      duration: { const: 1 },
      tickInterval: { const: 1 }, // one tick: an instant hit
      condition: null,
      minTier: 0,
      citation: 'items',
      assumptions: ['A45', 'A5'],
      approximate: true,
      falloff: true,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: false,
      ignoresResist: true,
      ignoresAmps: true,
    },
  ],
  modifiers: [],
  conditions: [],
  modelNotes:
    'Shooting an enemy hero deals HealthStealPctHero % of its max health, at most once per ProcCooldown; the damage ignores bullet and spirit resist and every amp, is reduced by falloff, and does not trigger item procs. Modelled with the page\'s reading (max-health damage) rather than the tooltip label "Hero Lifesteal %". The max health you steal, the healing and the decay of repeated procs (A45) are not modelled; the innate weapon damage % and bullet resist are automatic modifiers.',
};
