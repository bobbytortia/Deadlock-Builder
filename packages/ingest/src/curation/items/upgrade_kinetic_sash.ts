import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Kinetic Dash (upgrade_kinetic_sash), wiki page Kinetic_Dash rev 204484.
 * Toggle buff: BonusFireRate and BonusClipSize after a dash-jump (default on).
 */
const K = 'upgrade_kinetic_sash';

export const curation: Curation = {
  source: source('Kinetic_Dash', 204484),
  damage: [],
  modifiers: [
    modifier({ id: 'kinetic_dash_fire_rate', stat: 'fire_rate_pct', value: prop('BonusFireRate'), scope: 'bullet', condition: cid(K, 'buff'), citation: 'items' }),
    // ASSUMPTION(A61): the extra rounds last one magazine (M35 magazineLimited): in the shown clip, out of the sustained cycle
    modifier({ id: 'kinetic_dash_clip', stat: 'clip_size_flat', value: prop('BonusClipSize'), scope: 'bullet', condition: cid(K, 'buff'), citation: 'items', assumptions: ['A61'], magazineLimited: true }),
  ],
  conditions: [
    toggle(K, 'buff', 'Kinetic Dash buff (assumes active)', true),
  ],
  modelNotes:
    'One magazine per trigger (A61): the extra rounds last for the next magazine only, so they show in the clip size and the first magazine, and the sustained reload cycle leaves them out (M35). The item has no cooldown and can be refreshed while you have stamina (page), so a per-cooldown refresh is not modelled and sustained DPS does not include the extra rounds. The fire rate bonus is kept in the sustained cycle.',
};
