/** Disarming Hex (rev 221877): the active disarms the target and lowers its bullet resist. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, toggle, wikiSource } from './batch8-kit.ts';

const ON = 'item.upgrade_greater_withering_whip.active';

export const curation: Curation = {
  source: wikiSource('Disarming_Hex', 221877),
  damage: [],
  modifiers: [
    mod('bullet_shred', 'bullet_resist_shred', prop('BulletArmorReduction'), { target: 'enemy', scope: 'weapon', condition: ON, citation: 'damage_resistance' }),
  ],
  conditions: [toggle(ON, 'Disarming Hex is on the target', true)],
  modelNotes: 'You cast it yourself, so it is on by default (PA4). The disarm does not change your damage and is not modelled.',
};
