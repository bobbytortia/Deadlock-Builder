import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Counterspell (upgrade_counterspell), wiki page Counterspell rev 245415.
 * Toggle buff: SpiritPower flat spirit power for BuffDuration after a successful spell parry (default off).
 */
const K = 'upgrade_counterspell';

export const curation: Curation = {
  source: source('Counterspell', 245415),
  damage: [],
  modifiers: [
    modifier({ id: 'counterspell_spirit_power', stat: 'spirit_power', value: prop('SpiritPower'), scope: 'all', condition: cid(K, 'parried'), citation: 'spirit_power' }),
  ],
  conditions: [
    toggle(K, 'parried', 'Parried a spell (assumes inactive)', false),
  ],
  modelNotes:
    'Needs an enemy ability to parry, so the default is off. The cooldown starts only on a successful spell parry (page). The innate SpiritPowerInnate and health are automatic modifiers; the heal and move speed are not damage.',
};
