import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, stacks } from './batch6-kit.ts';

/**
 * Glass Cannon (upgrade_glass_cannon), wiki page Glass_Cannon rev 204464.
 * Stacks: FireRatePerKill fire rate % per hero kill, up to MaxStacks (default 0 kills).
 */
const K = 'upgrade_glass_cannon';

export const curation: Curation = {
  source: source('Glass_Cannon', 204464),
  damage: [],
  modifiers: [
    modifier({ id: 'glass_cannon_fire_rate', stat: 'fire_rate_pct', value: prop('FireRatePerKill'), scope: 'bullet', condition: cid(K, 'kill_stacks'), citation: 'stack' }),
  ],
  conditions: [
    stacks(K, 'kill_stacks', 'Hero kill stacks', prop('MaxStacks'), 0),
  ],
  modelNotes:
    'Kills are not part of a single fight, so stacks default to 0 (Task 10 ruling). BonusClipPerKill is unused: it is not in the tooltip and it is unclear whether it is permanent max ammo or a refill. The max health loss and the slow are not damage. The innate weapon damage % is an automatic modifier.',
};
