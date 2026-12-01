import type { Curation } from '../types.ts';
import { cid, modifier, num, prop, source, stacks } from './batch6-kit.ts';

/**
 * Spellslinger (upgrade_enchanted_holsters), wiki page Spellslinger rev 246606.
 * Stacks: BonusFireRate and a reload speed gain per stack, up to MaxStacks, built by casting in combat.
 */
const K = 'upgrade_enchanted_holsters';

export const curation: Curation = {
  source: source('Spellslinger', 246606),
  damage: [],
  modifiers: [
    modifier({ id: 'spellslinger_fire_rate', stat: 'fire_rate_pct', value: prop('BonusFireRate'), scope: 'bullet', condition: cid(K, 'spell_stacks'), citation: 'weapon_damage' }),
    // ASSUMPTION(A63)
    modifier({ id: 'spellslinger_reload', stat: 'reload_time_pct', value: num(10), scope: 'all', condition: cid(K, 'spell_stacks'), citation: 'weapon_damage', assumptions: ['A63'] }),
  ],
  conditions: [
    stacks(K, 'spell_stacks', 'Spell stacks (assumes full stacks)', prop('MaxStacks'), 6),
  ],
  modelNotes:
    'Stacks are built by your own casts, so they default to full (6). ReloadSpeedMultipler is -10 per stack ("Reload Time %"); the stat reload_time_pct is positive for a shorter reload, and a ValueRef cannot negate a prop, so the value is const 10 (A63) with a test that pins it to the data. The page notes the in-game stat pop-up wrongly shows the bonuses without stacks, which confirms they are per stack and conditional. Innate cooldown reduction is an automatic modifier.',
};
