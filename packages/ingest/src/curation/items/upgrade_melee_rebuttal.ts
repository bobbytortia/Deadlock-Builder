import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Rebuttal (upgrade_melee_rebuttal), wiki page Rebuttal rev 245294.
 * Toggle: BonusDamagePercent as +30% additive amp on all outgoing damage after a parry (default off).
 */
const K = 'upgrade_melee_rebuttal';

export const curation: Curation = {
  source: source('Rebuttal', 245294),
  damage: [],
  modifiers: [
    // ASSUMPTION(A22), ASSUMPTION(A66)
    modifier({ id: 'rebuttal_damage_amp', stat: 'amp_additive', value: prop('BonusDamagePercent'), scope: 'all', condition: cid(K, 'parry_buff'), citation: 'damage_amplification', target: 'enemy', assumptions: ['A22', 'A66'] }),
  ],
  conditions: [
    toggle(K, 'parry_buff', 'Parried an attack (assumes inactive)', false),
  ],
  modelNotes:
    'Needs a parry of an enemy attack, so the default is off. +30% on all outgoing damage (Task 10 ruling), modelled as an additive amp on the A22 pool; cites Damage Amplification rev 246656, "Outgoing Amplifiers". The parried damage returned to the attacker depends on incoming damage and is out of scope (as Return Fire). The heal is not damage.',
};
