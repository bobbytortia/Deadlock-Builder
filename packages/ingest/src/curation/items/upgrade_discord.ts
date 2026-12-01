/**
 * Scourge: active, an aura that deals a % of enemies' max health per second, scaling with spirit power
 * (wiki page Scourge, rev 221886). Modelled as a self-cast: the target is hit while inside AuraRadius.
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Scourge', url: 'https://deadlock.wiki/Scourge', revid: 221886 },
  damage: [
    {
      kind: 'percent_health',
      id: 'aura',
      label: 'Aura',
      condition: 'item.upgrade_discord.in_aura',
      minTier: 0,
      citation: 'items',
      // ASSUMPTION(A80): the radius gate compares the input distance with the aura radius (self-cast).
      assumptions: ['A80'],
      approximate: true,
      damageType: 'spirit',
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
      percentPerSecond: { prop: 'MaxHealthPercentAsDPS' },
      of: 'max',
      duration: { prop: 'AbilityDuration' },
      tickInterval: { prop: 'TickRate' },
    },
  ],
  modifiers: [],
  conditions: [
    {
      kind: 'context',
      id: 'item.upgrade_discord.in_aura',
      label: 'Target inside the aura (self-cast)',
      source: 'distance',
      op: 'lte',
      threshold: { prop: 'AuraRadius' },
    },
  ],
  modelNotes:
    'Self-cast aura: MaxHealthPercentAsDPS of the target\'s max health per second for AbilityDuration, in ticks of TickRate, while the target is within AuraRadius (A80). Casting on an ally, the spirit resist and debuff resist it grants, and the debuff reduction are not modelled. Only one instance can be active and effects do not stack (page).',
};
