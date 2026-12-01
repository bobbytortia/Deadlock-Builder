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
    // ASSUMPTION(A61)
    modifier({ id: 'kinetic_dash_clip', stat: 'clip_size_flat', value: prop('BonusClipSize'), scope: 'bullet', condition: cid(K, 'buff'), citation: 'items', assumptions: ['A61'] }),
  ],
  conditions: [
    toggle(K, 'buff', 'Kinetic Dash buff (assumes active)', true),
  ],
  modelNotes:
    'One magazine per trigger: the extra rounds last for the next magazine only; sustained DPS uses one magazine per cooldown (A61), which this model approximates by adding the rounds to every magazine. The item has no cooldown and can be refreshed while you have stamina (page).',
};
