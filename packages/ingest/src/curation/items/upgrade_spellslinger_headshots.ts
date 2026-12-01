import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, stacks } from './batch6-kit.ts';

/**
 * Spirit Rend (upgrade_spellslinger_headshots), wiki page Spirit_Rend rev 204549.
 * Shred and stacks: base spirit shred TechArmorDamageReduction always on; MagicResistReduction per headshot stack up to MaxStacks (needs headshots).
 */
const K = 'upgrade_spellslinger_headshots';

export const curation: Curation = {
  source: source('Spirit_Rend', 204549),
  damage: [],
  modifiers: [
    modifier({ id: 'spirit_rend_base_shred', stat: 'spirit_resist_shred', value: prop('TechArmorDamageReduction'), scope: 'spirit', condition: null, citation: 'damage_resistance', target: 'enemy' }),
    modifier({ id: 'spirit_rend_stack_shred', stat: 'spirit_resist_shred', value: prop('MagicResistReduction'), scope: 'spirit', condition: cid(K, 'headshot_stacks'), citation: 'damage_resistance', target: 'enemy', requires: 'headshots' }),
  ],
  conditions: [
    stacks(K, 'headshot_stacks', 'Headshot stacks (full at a headshot rate above 0)', prop('MaxStacks'), 4),
  ],
  modelNotes:
    'The base debuff is applied by your bullets, so it is always on. The page says the base and the stacks multiply, 1 - (1 - base) x (1 - per stack x stacks), which is the M8 combination of two shred modifiers. The stack modifier requires a headshot rate above 0 (headshot-built stacks are full only then). The default of 4 equals MaxStacks and is pinned by a test. Spread-shot headshots count and new stacks refresh all. The ramp (headshots per cooldown) is not stored.',
};
