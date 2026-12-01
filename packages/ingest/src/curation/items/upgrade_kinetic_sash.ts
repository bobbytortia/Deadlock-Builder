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
    // ASSUMPTION(A61): a dash before each magazine, so the extra rounds are in every magazine
    modifier({ id: 'kinetic_dash_clip', stat: 'clip_size_flat', value: prop('BonusClipSize'), scope: 'bullet', condition: cid(K, 'buff'), citation: 'items', assumptions: ['A61'] }),
  ],
  conditions: [
    toggle(K, 'buff', 'Kinetic Dash buff (assumes active)', true),
  ],
  modelNotes:
    'Assumes a dash before each magazine (A61): the +25% fire rate and the +6 rounds count in every magazine, so sustained DPS includes both. The extra rounds really last one magazine per trigger and the fire rate buff for AbilityDuration; the item has no cooldown and can be refreshed while you have stamina (page).',
};
