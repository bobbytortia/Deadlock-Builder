/**
 * Alchemical Fire: active flask, a ramping spirit DoT plus a bullet-resist reduction (wiki page Alchemical_Fire, rev 221885).
 * Tick model per the gate ruling: the page's tick model (damage on contact, then every TickRate) with the data values.
 * The flask and its toggle are ground effects (M42): the target is in the area for `combat.groundStaySeconds` per cast (A134).
 */
import type { Curation } from '../types.ts';

export const curation: Curation = {
  source: { page: 'Alchemical_Fire', url: 'https://deadlock.wiki/Alchemical_Fire', revid: 221885 },
  damage: [
    {
      kind: 'dot',
      id: 'flask',
      label: 'Flask',
      condition: null,
      minTier: 0,
      citation: 'items',
      // ASSUMPTION(A29): the page's tick model with the data values (ticks = floor(duration / interval), the first on contact);
      // it replaces A5 for this ramping DoT.
      assumptions: ['A29'],
      approximate: true,
      damageType: 'spirit',
      falloff: false,
      canCrit: false,
      critBonusPct: null,
      additiveAmpsApply: true,
      dps: { prop: 'DPS' },
      duration: { prop: 'AbilityDuration' },
      tickInterval: { prop: 'TickRate' },
      ramp: { increasePerTick: { prop: 'DPSIncrease' }, cap: { prop: 'DPSMax' } },
      // M42 (A134): the flask is a ground area the target can walk out of; only the ticks while it stays in count
      zone: true,
    },
  ],
  modifiers: [
    {
      id: 'flask_shred',
      condition: 'item.upgrade_thermal_detonator.flask_active',
      minTier: 0,
      citation: 'damage_resistance',
      assumptions: [],
      approximate: false,
      stat: 'bullet_resist_shred',
      target: 'enemy',
      value: { prop: 'BulletArmorReduction' },
      scope: 'weapon', // weapon scope covers melee, which takes bullet resist (M8), like the other shred items
    },
  ],
  conditions: [
    {
      kind: 'toggle',
      id: 'item.upgrade_thermal_detonator.flask_active',
      label: 'Target stands in the flask (bullet resist reduced)',
      default: true,
      // M42: in a fight the reduction holds only while the target stands in the flask
      zone: true,
    },
  ],
  modelNotes:
    'Ramping spirit DoT: damage on contact, then every TickRate, starting at DPS and rising by DPSIncrease per tick up to DPSMax. The page quotes 384 total at 10 spirit power and a start at 50% of the max, which do not reproduce from the data (390.6 at 10 spirit power); by ruling the page\'s tick model is used with the data values. The bullet-resist reduction is on while the target stands in the flask (toggle, default on). The 50% reduction against non-heroes is not modelled.',
};
