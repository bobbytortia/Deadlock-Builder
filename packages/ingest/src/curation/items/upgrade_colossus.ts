import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Colossus (upgrade_colossus), wiki page Colossus rev 214661.
 * Toggle buff: BonusMeleeDamagePercent melee damage % while the active is running (default on).
 */
const K = 'upgrade_colossus';

export const curation: Curation = {
  source: source('Colossus', 214661),
  damage: [],
  modifiers: [
    modifier({ id: 'colossus_melee_damage', stat: 'melee_damage_pct', value: prop('BonusMeleeDamagePercent'), scope: 'melee', condition: cid(K, 'active'), citation: 'weapon_damage' }),
  ],
  conditions: [
    toggle(K, 'active', 'Colossus active (assumes active)', true),
  ],
  modelNotes:
    'Self-triggered by the active, so on by default. The melee % multiplies the melee hit (A17); melee-scaling abilities benefit (page). Resists, the slow and the model growth are not damage. Innate base health and weapon damage % are automatic modifiers.',
};
