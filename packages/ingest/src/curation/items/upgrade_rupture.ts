/**
 * Decay: active, a spirit DoT that takes a % of the target's current health each second (wiki page Decay, rev 238812).
 * The page: total = 1 - (1 - rate)^duration of current health, so it compounds (M25).
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Decay', url: 'https://deadlock.wiki/Decay', revid: 238812 },
  damage: [
    {
      kind: 'percent_health',
      id: 'bleed',
      label: 'Bleed',
      condition: null,
      minTier: 0,
      citation: 'items',
      // ASSUMPTION(A28): the non-lethal floor is ignored; mitigation sits inside the exponent.
      assumptions: ['A28'],
      approximate: true,
      damageType: 'spirit',
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
      percentPerSecond: { prop: 'DotHealthPercent' },
      of: 'current',
      duration: { prop: 'AbilityDuration' },
      tickInterval: { prop: 'TickRate' },
      compounding: true,
    },
  ],
  modifiers: [],
  conditions: [],
  modelNotes:
    'Compounding current-health spirit DoT: each TickRate takes DotHealthPercent of the health left; the page gives total = 1 - (1 - rate)^duration. The damage is non-lethal; the floor is ignored (A28). The page says Decay applies no item procs except Spirit Burn, which the engine cannot filter; the heal reduction is a defensive effect and is not modelled.',
};
