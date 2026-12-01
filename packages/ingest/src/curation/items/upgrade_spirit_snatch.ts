/**
 * Spirit Snatch (upgrade_spirit_snatch). Wiki page "Spirit_Snatch", revid 241715 (data/item-pages.json).
 * Owning it does not add Spirit Strike's effect: every value is Spirit Snatch's own prop.
 */
import type { Curation } from '../types.ts';

const STEAL = 'item.upgrade_spirit_snatch.steal';

export const curation: Curation = {
  source: { page: 'Spirit_Snatch', url: 'https://deadlock.wiki/Spirit_Snatch', revid: 241715 },
  damage: [
    {
      kind: 'on_hit_proc',
      id: 'proc',
      label: 'Spirit Snatch',
      damageType: 'spirit',
      trigger: 'melee', // PA6: once per heavy melee in the combo
      amount: { prop: 'SpiritDamage' },
      procChancePct: null,
      cooldown: { prop: 'AbilityCooldown' },
      extraTargets: null,
      condition: null,
      minTier: 0,
      citation: 'items',
      assumptions: ['A47'],
      approximate: true,
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
    },
  ],
  modifiers: [
    {
      id: 'spirit_resist_steal',
      stat: 'spirit_resist_shred',
      target: 'enemy',
      value: { prop: 'TechArmorDamageReduction' },
      scope: 'spirit',
      condition: STEAL,
      minTier: 0,
      citation: 'damage_resistance',
      assumptions: [],
      approximate: false,
    },
    {
      // ASSUMPTION(A47): the stolen spirit power is a build-wide spirit power bonus, so it also raises this proc's own damage.
      id: 'spirit_power_steal',
      stat: 'spirit_power',
      target: 'self',
      value: { prop: 'TechPowerGain' },
      scope: 'all',
      condition: STEAL,
      minTier: 0,
      citation: 'items',
      assumptions: ['A47'],
      approximate: true,
    },
  ],
  conditions: [{ kind: 'toggle', id: STEAL, label: 'Spirit Snatch steal active (heavy melee landed)', default: true }],
  modelNotes:
    'A melee hit on a hero adds spirit damage, takes spirit resist from the target and gives you spirit power, once per cooldown. Counted once as the heavy melee in the combo (PA6); the 30% reduction for light melee (LightMeleeReduction) is not used. The steal is a toggle, default on. The spirit resist you gain (TechArmorGain, unit unknown) and the target\'s lost spirit power (TechPowerReduction) are defensive and not modelled. Innate melee damage and health are automatic modifiers.',
};
// ASSUMPTION(A47): the stolen spirit power applies to every spirit effect in the build, including this item's own damage.
