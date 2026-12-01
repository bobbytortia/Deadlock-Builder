/**
 * Spirit Strike (upgrade_acolytes_glove). Wiki page "Spirit_Strike", revid 204555 (data/item-pages.json).
 */
import type { Curation } from '../types.ts';

const DEBUFF = 'item.upgrade_acolytes_glove.debuff';

export const curation: Curation = {
  source: { page: 'Spirit_Strike', url: 'https://deadlock.wiki/Spirit_Strike', revid: 204555 },
  damage: [
    {
      kind: 'on_hit_proc',
      id: 'proc',
      label: 'Spirit Strike',
      damageType: 'spirit',
      trigger: 'melee', // PA6: counted once per heavy melee in the combo; no per-second rate
      amount: { prop: 'SpiritDamage' },
      procChancePct: null,
      cooldown: { prop: 'AbilityCooldown' },
      extraTargets: null,
      condition: null,
      minTier: 0,
      citation: 'items',
      assumptions: [],
      approximate: false,
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
    },
  ],
  modifiers: [
    {
      id: 'spirit_resist_debuff',
      stat: 'spirit_resist_shred',
      target: 'enemy',
      value: { prop: 'TechArmorDamageReduction' },
      scope: 'spirit',
      condition: DEBUFF,
      minTier: 0,
      citation: 'damage_resistance',
      assumptions: [],
      approximate: false,
    },
  ],
  conditions: [
    // The debuff comes with the melee hit that your combo includes, so it is on by default.
    { kind: 'toggle', id: DEBUFF, label: 'Spirit Strike debuff active (melee hit landed)', default: true },
  ],
  modelNotes:
    'A melee hit on a hero adds spirit damage and a spirit-resist reduction, once per cooldown. Counted once, as the heavy melee in the combo (PA6); the longer cooldown after a light melee (LightMeleeCooldownMult) is not used. The debuff is a toggle, default on, and lowers all your spirit damage on the target.',
};
