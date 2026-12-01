import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Cultist Sacrifice (upgrade_non_player_bonus_sacrifice), wiki page Cultist_Sacrifice rev 218993.
 * Toggle buff: BaseAttackDamagePercent (grows with boons) and BonusAbilityCharges for a long duration after consuming an NPC (default on).
 */
const K = 'upgrade_non_player_bonus_sacrifice';

export const curation: Curation = {
  source: source('Cultist_Sacrifice', 218993),
  damage: [],
  modifiers: [
    modifier({ id: 'cultist_weapon_damage', stat: 'weapon_damage_pct', value: prop('BaseAttackDamagePercent'), scope: 'weapon', condition: cid(K, 'buff'), citation: 'weapon_damage' }),
    // ASSUMPTION(A64)
    modifier({ id: 'cultist_charges', stat: 'ability_charges', value: prop('BonusAbilityCharges'), scope: 'all', condition: cid(K, 'buff'), citation: 'items', assumptions: ['A64'] }),
  ],
  conditions: [
    toggle(K, 'buff', 'Cultist Sacrifice buff (assumes active)', true),
  ],
  modelNotes:
    'Self-triggered by the active, so on by default. The weapon damage % grows per boon (A15). BonusAbilityCharges is a count of charges although the data unit says seconds (A64). The NPC-only bonuses (NonPlayerBonusWeaponPower, resist, souls, bonus health, range) are out of scope; the buff survives death (page). Duration and cooldown stay in the props.',
};
