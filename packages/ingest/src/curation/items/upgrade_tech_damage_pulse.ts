/**
 * Torment Pulse: a passive pulse of spirit damage to the nearest enemies every AbilityCooldown seconds
 * (wiki page Torment_Pulse, rev 236255). A pulse with no duration (M30).
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Torment_Pulse', url: 'https://deadlock.wiki/Torment_Pulse', revid: 236255 },
  damage: [
    {
      kind: 'pulse',
      id: 'pulse',
      label: 'Pulse',
      condition: 'item.upgrade_tech_damage_pulse.in_radius',
      minTier: 0,
      citation: 'items',
      // ASSUMPTION(A80): the radius gate compares the input distance with the item's radius.
      assumptions: ['A80'],
      approximate: true,
      damageType: 'spirit',
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
      perPulse: { prop: 'DamagePulseAmount' },
      interval: { prop: 'AbilityCooldown' },
      duration: null,
    },
  ],
  modifiers: [],
  conditions: [
    {
      kind: 'context',
      id: 'item.upgrade_tech_damage_pulse.in_radius',
      label: 'Target within the pulse radius',
      source: 'distance',
      op: 'lte',
      threshold: { prop: 'DamagePulseRadius' },
    },
  ],
  modelNotes:
    'Passive spirit pulse on one target every AbilityCooldown seconds (the item hits the nearest two enemies; the calculator has one target). Sustained = pulse / interval (M30). On only while the input distance is within DamagePulseRadius (A80). The page notes it constantly triggers on-spirit-damage effects; those are not added here.',
};
