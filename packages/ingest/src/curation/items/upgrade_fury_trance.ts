import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Fury Trance (upgrade_fury_trance), wiki page Fury_Trance rev 214682.
 * Toggle buff: ActiveBonusFireRate while the active is running (default off: it silences you).
 */
const K = 'upgrade_fury_trance';

export const curation: Curation = {
  source: source('Fury_Trance', 214682),
  damage: [],
  modifiers: [
    modifier({ id: 'fury_trance_fire_rate', stat: 'fire_rate_pct', value: prop('ActiveBonusFireRate'), scope: 'bullet', condition: cid(K, 'active'), citation: 'items' }),
  ],
  conditions: [
    toggle(K, 'active', 'Fury Trance active (silences you; assumes inactive)', false),
  ],
  modelNotes:
    'Default off per the gate ruling: while it runs your abilities cannot be cast. It does not interrupt abilities already cast (page). Duration and cooldown stay in the props. Innate lifesteal, health and weapon damage % are automatic modifiers.',
};
