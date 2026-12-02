/**
 * Item curation batch 8: ability bonuses, amps, shred, cooldown/duration, rest.
 * Reserved assumption range: A100-A119.
 * Keys must be unique across batches (curation/index.ts throws on a duplicate).
 *
 * upgrade_return_fire is registered as `unmodelled` with a note (documented exception: damage depends on incoming damage).
 */
import type { Curation } from '../types.ts';
import { noDamageItems } from './batch8-no-damage.ts';
import { curation as upgrade_melee_charge } from './upgrade_melee_charge.ts';
import { curation as upgrade_tech_defense_shredders } from './upgrade_tech_defense_shredders.ts';
import { curation as upgrade_crushing_fists } from './upgrade_crushing_fists.ts';
import { curation as upgrade_arcane_surge } from './upgrade_arcane_surge.ts';
import { curation as upgrade_magic_tempo } from './upgrade_magic_tempo.ts';
import { curation as upgrade_arcane_extension } from './upgrade_arcane_extension.ts';
import { curation as upgrade_quick_silver } from './upgrade_quick_silver.ts';
import { curation as upgrade_cooldown_reduction } from './upgrade_cooldown_reduction.ts';
import { curation as upgrade_imbued_duration_extender } from './upgrade_imbued_duration_extender.ts';
import { curation as upgrade_magic_storm } from './upgrade_magic_storm.ts';
import { curation as upgrade_glitch } from './upgrade_glitch.ts';
import { curation as upgrade_ultimate_burst } from './upgrade_ultimate_burst.ts';
import { curation as upgrade_ethereal_bullets } from './upgrade_ethereal_bullets.ts';
import { curation as upgrade_transcendent_cooldown } from './upgrade_transcendent_cooldown.ts';
import { curation as upgrade_diviners_kevlar } from './upgrade_diviners_kevlar.ts';
import { curation as upgrade_escalating_exposure } from './upgrade_escalating_exposure.ts';
import { curation as upgrade_bullet_resist_shredder } from './upgrade_bullet_resist_shredder.ts';
import { curation as upgrade_magic_vulnerability } from './upgrade_magic_vulnerability.ts';
import { curation as upgrade_spirit_sap } from './upgrade_spirit_sap.ts';
import { curation as upgrade_headshot_booster2 } from './upgrade_headshot_booster2.ts';
import { curation as upgrade_banshee_slugs } from './upgrade_banshee_slugs.ts';
import { curation as upgrade_bullet_armor_reduction_aura } from './upgrade_bullet_armor_reduction_aura.ts';
import { curation as upgrade_withering_whip } from './upgrade_withering_whip.ts';
import { curation as upgrade_greater_withering_whip } from './upgrade_greater_withering_whip.ts';
import { curation as upgrade_extra_charge } from './upgrade_extra_charge.ts';
import { curation as upgrade_rapid_recharge } from './upgrade_rapid_recharge.ts';
import { curation as upgrade_ability_power_shard } from './upgrade_ability_power_shard.ts';
import { curation as upgrade_cheat_death } from './upgrade_cheat_death.ts';
import { curation as upgrade_mystic_reverb } from './upgrade_mystic_reverb.ts';
import { curation as upgrade_ability_refresher } from './upgrade_ability_refresher.ts';
import { curation as upgrade_absorbing_armor } from './upgrade_absorbing_armor.ts';
import { curation as upgrade_rechargingbullets } from './upgrade_rechargingbullets.ts';
import { curation as upgrade_suppressor } from './upgrade_suppressor.ts';
import { curation as upgrade_juggernaut } from './upgrade_juggernaut.ts';

/** Return Fire (rev 215726): ruling 8, stays unmodelled; no effects, the innate modifiers still come from the normaliser. */
const upgrade_return_fire: Curation = {
  source: { page: 'Return_Fire', url: 'https://deadlock.wiki/Return_Fire', revid: 215726 },
  damage: [],
  modifiers: [],
  conditions: [],
  modelStatus: 'unmodelled',
  modelNotes: 'damage depends on incoming damage; project 2',
};

export const items: Record<string, Curation> = {
  upgrade_melee_charge,
  upgrade_tech_defense_shredders,
  upgrade_crushing_fists,
  upgrade_arcane_surge,
  upgrade_magic_tempo,
  upgrade_arcane_extension,
  upgrade_quick_silver,
  upgrade_cooldown_reduction,
  upgrade_imbued_duration_extender,
  upgrade_magic_storm,
  upgrade_glitch,
  upgrade_ultimate_burst,
  upgrade_ethereal_bullets,
  upgrade_transcendent_cooldown,
  upgrade_diviners_kevlar,
  upgrade_escalating_exposure,
  upgrade_bullet_resist_shredder,
  upgrade_magic_vulnerability,
  upgrade_spirit_sap,
  upgrade_headshot_booster2,
  upgrade_banshee_slugs,
  upgrade_bullet_armor_reduction_aura,
  upgrade_withering_whip,
  upgrade_greater_withering_whip,
  upgrade_extra_charge,
  upgrade_rapid_recharge,
  upgrade_ability_power_shard,
  upgrade_cheat_death,
  upgrade_mystic_reverb,
  upgrade_ability_refresher,
  upgrade_absorbing_armor,
  upgrade_rechargingbullets,
  upgrade_return_fire,
  upgrade_suppressor,
  upgrade_juggernaut,
  ...noDamageItems,
};
