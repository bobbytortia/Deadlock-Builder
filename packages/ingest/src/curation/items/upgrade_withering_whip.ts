/** Rusted Barrel (rev 221876): the active lowers the target's bullet resist (and fire rate). Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, toggle, wikiSource } from './batch8-kit.ts';

const ON = 'item.upgrade_withering_whip.active';

export const curation: Curation = {
  source: wikiSource('Rusted_Barrel', 221876),
  damage: [],
  modifiers: [
    mod('bullet_shred', 'bullet_resist_shred', prop('BulletArmorReduction'), { target: 'enemy', scope: 'weapon', condition: ON, citation: 'damage_resistance' }),
  ],
  conditions: [toggle(ON, 'Rusted Barrel is on the target', true)],
  modelNotes: 'You cast it yourself, so it is on by default (PA4). The fire rate slow is an enemy stat and does not change your damage.',
};
