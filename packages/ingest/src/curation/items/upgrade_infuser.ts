import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Infuser (upgrade_infuser), wiki page Infuser rev 214648.
 * Toggle buff: BonusSpirit flat spirit power while the active is running (default on).
 */
const K = 'upgrade_infuser';

export const curation: Curation = {
  source: source('Infuser', 214648),
  damage: [],
  modifiers: [
    modifier({ id: 'infuser_spirit_power', stat: 'spirit_power', value: prop('BonusSpirit'), scope: 'all', condition: cid(K, 'active'), citation: 'spirit_power' }),
  ],
  conditions: [
    toggle(K, 'active', 'Infuser active (assumes active)', true),
  ],
  modelNotes:
    'Self-triggered by the active, so on by default. The big spirit lifesteal is not damage. The innate spirit power, lifesteal, resist and health are automatic modifiers. The page is empty.',
};
