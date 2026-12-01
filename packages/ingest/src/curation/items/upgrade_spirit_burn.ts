/**
 * Spirit Burn (upgrade_spirit_burn). Wiki page "Spirit Burn", revid 204546 (data/item-pages.json).
 * The page only lists the healing it reduces; the trigger, explosion, burn and per-target cooldown come from the item's own
 * tooltip and props (Data:ItemData / Data:ItemCards).
 */
import type { Curation } from '../types.ts';

const common = {
  condition: null,
  minTier: 0,
  citation: 'items' as const,
  falloff: false,
  canCrit: false,
  critBonusPct: null,
  additiveAmpsApply: true,
};

export const curation: Curation = {
  source: { page: 'Spirit_Burn', url: 'https://deadlock.wiki/Spirit_Burn', revid: 204546 },
  damage: [
    {
      ...common,
      kind: 'on_hit_proc',
      id: 'proc',
      label: 'Spirit Burn trigger',
      damageType: 'spirit',
      trigger: 'ability_damage',
      amount: { const: 0 }, // structural zero: the trigger itself deals nothing, the explosion and the burn are nested
      procChancePct: null,
      cooldown: { prop: 'ImmunityDuration' }, // per-target cooldown: one proc per combo (A120)
      extraTargets: null,
      minTriggerDamage: { prop: 'DamageThreshold' }, // M34: the SUM of the combo's spirit ability damage must reach this
      accumulate: { windowSeconds: { prop: 'DamageThresholdDuration' } },
      onTrigger: ['explosion', 'burn'],
      // ASSUMPTION(A120): the whole combo lands within DamageThresholdDuration.
      assumptions: ['A120'],
      approximate: true,
    },
    {
      ...common,
      kind: 'instant',
      id: 'explosion',
      label: 'Explosion',
      damageType: 'spirit',
      amount: { prop: 'ExplosionDamage' },
      hits: { const: 1 },
      assumptions: [],
      approximate: false,
    },
    {
      ...common,
      kind: 'dot',
      id: 'burn',
      label: 'Burn',
      damageType: 'spirit',
      dps: { prop: 'DPS' },
      duration: { prop: 'DebuffDuration' },
      tickInterval: { prop: 'TickRate' },
      // ASSUMPTION(A5): floor(duration / interval) ticks
      assumptions: ['A5'],
      approximate: true, // lists A5 (tick rounding), so the badge shows
    },
  ],
  modifiers: [],
  conditions: [],
  modelNotes:
    'The explosion and the burn fire once per combo, when the combined spirit damage of your abilities (after amps; item damage is not counted) reaches DamageThreshold. ' +
    'ASSUMPTION(A120): the whole combo lands within the 5 s window. The 20 s per-target immunity is longer than any combo, so it procs once. ' +
    'Half damage against non-heroes, the reduced-healing debuff and the explosion radius are not modelled (one hero target). The innate ability range bonus is an automatic modifier.',
};
