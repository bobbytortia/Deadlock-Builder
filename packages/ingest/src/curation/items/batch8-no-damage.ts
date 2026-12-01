/**
 * Batch 8 items whose pages were read and confirmed to change none of your damage numbers (modelStatus `no_damage`).
 * Innate stats (spirit power, resists, health) are applied automatically by the item normaliser; they stay.
 */
import type { Curation } from '../types.ts';
import { wikiSource } from './batch8-kit.ts';

const noDamage = (page: string, revid: number, why: string): Curation => ({
  source: wikiSource(page, revid),
  damage: [],
  modifiers: [],
  conditions: [],
  modelStatus: 'no_damage',
  modelNotes: why,
});

export const noDamageItems: Record<string, Curation> = {
  upgrade_proc_silence: noDamage(
    'Silencer',
    204535,
    'Page and tooltip read: a bullet build-up silences the target and a debuff lowers the target\'s outgoing spirit damage. Neither changes your damage (survivability is for later). The innate spirit resist is applied automatically.',
  ),
  upgrade_magic_reach: noDamage(
    'Mystic_Expansion',
    204502,
    'Page and tooltip read: the imbued ability gets more range and effect radius. Range and radius enter no damage value the engine computes.',
  ),
  upgrade_soaring_spirit: noDamage(
    'Improved_Spirit',
    204480,
    'Page is empty; tooltip read: only innate stats. The flat spirit power is applied automatically; the rest is health and movement.',
  ),
  upgrade_tech_range: noDamage(
    'Greater_Expansion',
    204463,
    'Page and tooltip read: more range and radius for abilities and items. Range and radius enter no damage value the engine computes, so the range stat is not applied. The innate spirit resist is applied automatically.',
  ),
  upgrade_spirit_bubble: noDamage(
    'Spirit_Shielding',
    214709,
    'Page and tooltip read: a barrier and spirit resist after you take heavy spirit damage. Defensive only.',
  ),
  upgrade_weapon_shielding: noDamage(
    'Weapon_Shielding',
    204580,
    'Page and tooltip read: a barrier and bullet resist after you take heavy weapon damage (melee counts toward the threshold). Defensive only.',
  ),
  upgrade_warp_stone: noDamage(
    'Warp_Stone',
    214686,
    'Page and tooltip read: a short teleport plus bullet resist. Movement and defence only.',
  ),
  upgrade_inhibitor: noDamage(
    'Inhibitor',
    245337,
    'Page and tooltip read: a bullet build-up lowers the target\'s outgoing damage and healing. That cuts the enemy\'s damage, not yours. The innate weapon damage % and health are applied automatically.',
  ),
  upgrade_spellbreaker: noDamage(
    'Spellbreaker',
    221900,
    'Page and tooltip read: the next big spirit hit you take is reduced, and stun durations shorten. Defensive only.',
  ),
};
