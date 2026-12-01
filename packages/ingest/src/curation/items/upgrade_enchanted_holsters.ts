import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, stacks } from './batch6-kit.ts';

/**
 * Spellslinger (upgrade_enchanted_holsters), wiki page Spellslinger rev 246606.
 * Stacks: BonusFireRate and a reload speed gain per stack, up to MaxStacks, built by casting in combat.
 */
const K = 'upgrade_enchanted_holsters';

export const curation: Curation = {
  source: source('Spellslinger', 246606),
  damage: [],
  modifiers: [
    modifier({ id: 'spellslinger_fire_rate', stat: 'fire_rate_pct', value: prop('BonusFireRate'), scope: 'bullet', condition: cid(K, 'spell_stacks'), citation: 'stack' }),
    // ReloadSpeedMultipler is -10 per stack ("Reload Time %"); reload_time_pct is positive for a shorter reload, so the prop is negated
    modifier({ id: 'spellslinger_reload', stat: 'reload_time_pct', value: { prop: 'ReloadSpeedMultipler', negate: true }, scope: 'all', condition: cid(K, 'spell_stacks'), citation: 'stack' }),
  ],
  conditions: [
    stacks(K, 'spell_stacks', 'Spell stacks (assumes full stacks)', prop('MaxStacks'), 6),
  ],
  modelNotes:
    'Stacks are built by your own casts, so they default to full (6). ReloadSpeedMultipler is -10 per stack ("Reload Time %"); the stat reload_time_pct is positive for a shorter reload, so the modifier negates the prop (ValueRef negate). The page notes the in-game stat pop-up wrongly shows the bonuses without stacks, which confirms they are per stack and conditional. Innate cooldown reduction is an automatic modifier.',
};
