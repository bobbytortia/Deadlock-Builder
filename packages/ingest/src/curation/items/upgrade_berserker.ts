import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, stacks } from './batch6-kit.ts';

/**
 * Berserker (upgrade_berserker), wiki page Berserker rev 245437.
 * Stacks: WeaponPowerPerStack weapon damage % per stack of damage taken, up to MaxStacks.
 */
const K = 'upgrade_berserker';

export const curation: Curation = {
  source: source('Berserker', 245437),
  damage: [],
  modifiers: [
    modifier({ id: 'berserker_weapon_damage', stat: 'weapon_damage_pct', value: prop('WeaponPowerPerStack'), scope: 'weapon', condition: cid(K, 'damage_stacks'), citation: 'stack' }),
  ],
  conditions: [
    stacks(K, 'damage_stacks', 'Damage-taken stacks', prop('MaxStacks'), 0),
  ],
  modelNotes:
    'Stacks need an enemy action (taking damage), so the default is 0. New stacks refresh all existing ones and are counted before resists (page). The rate would need an incoming-damage model, so ramp is left unset. Innate bullet resist is an automatic modifier.',
};
