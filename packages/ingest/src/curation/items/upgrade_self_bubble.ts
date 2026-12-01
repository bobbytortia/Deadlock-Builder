import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Ethereal Shift (upgrade_self_bubble), wiki page Ethereal_Shift rev 204450.
 * Toggle buff: BonusSpirit flat spirit power for BuffDuration after the float (default on).
 */
const K = 'upgrade_self_bubble';

export const curation: Curation = {
  source: source('Ethereal_Shift', 204450),
  damage: [],
  modifiers: [
    modifier({ id: 'ethereal_shift_spirit_power', stat: 'spirit_power', value: prop('BonusSpirit'), scope: 'all', condition: cid(K, 'buff'), citation: 'spirit_power' }),
  ],
  conditions: [
    toggle(K, 'buff', 'Ethereal Shift buff (assumes active)', true),
  ],
  modelNotes:
    'Self-triggered by the active, so on by default; the buffs come after the float (tooltip condition "after proc"). Spirit resist and move speed are not damage.',
};
