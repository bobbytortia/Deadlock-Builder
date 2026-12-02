/** Disarming Hex (rev 221877): the active disarms the target and lowers its bullet resist. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, toggle, wikiSource } from './batch8-kit.ts';

const ON = 'item.upgrade_greater_withering_whip.active';

export const curation: Curation = {
  source: wikiSource('Disarming_Hex', 221877),
  damage: [],
  modifiers: [
    mod('bullet_shred', 'bullet_resist_shred', prop('BulletArmorReduction'), { target: 'enemy', scope: 'weapon', condition: ON, citation: 'damage_resistance' }),
    // Lane mode (spec §5.4), ASSUMPTION(A130): a disarm stops the target's primary fire, so it is modelled as -100% of the target's weapon damage while it lasts.
    mod('disarm', 'enemy_weapon_damage_pct', { const: -100 }, { target: 'enemy', scope: 'all', condition: ON, citation: 'items', assumptions: ['A130'] }),
  ],
  conditions: [toggle(ON, 'Disarming Hex is on the target', true)],
  modelNotes: 'You cast it yourself, so it is on by default (PA4). The disarm does not change your damage. Lane mode models it as -100% of the target\'s weapon damage for the disarm\'s duration (A130); the page notes it does not stop weapon damage that is not primary fire.',
};
