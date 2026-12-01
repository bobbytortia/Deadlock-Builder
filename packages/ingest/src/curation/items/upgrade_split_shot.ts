import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, stacks } from './batch6-kit.ts';

/**
 * Split Shot (upgrade_split_shot), wiki page Split_Shot rev 204556.
 * Stacks: WeaponDamagePerStack weapon damage % per stack, up to MaxStacks, only from hitting 2+ heroes with one shot.
 */
const K = 'upgrade_split_shot';

export const curation: Curation = {
  source: source('Split_Shot', 204556),
  damage: [],
  modifiers: [
    modifier({ id: 'split_shot_weapon_damage', stat: 'weapon_damage_pct', value: prop('WeaponDamagePerStack'), scope: 'weapon', condition: cid(K, 'heroes_hit'), citation: 'stack' }),
  ],
  conditions: [
    stacks(K, 'heroes_hit', 'Damage stacks (needs 2+ heroes hit per shot)', prop('MaxStacks'), 0),
  ],
  modelNotes:
    'The multishot hits each target once, so single-target damage does not rise; only stacks from hitting two or more heroes with one shot add weapon damage %. Default 0 stacks per the gate ruling. BulletSplitShot, the spread and the bonus-shots duration are not damage numbers.',
};
