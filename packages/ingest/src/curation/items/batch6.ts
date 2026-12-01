/**
 * Item curation batch 6: context/headshot bonuses, ramping stacks, toggle buffs.
 * Reserved assumption range: A60-A79.
 * Keys must be unique across batches (curation/index.ts throws on a duplicate).
 */
import type { Curation } from '../types.ts';
import { curation as upgrade_active_reload } from './upgrade_active_reload.ts';
import { curation as upgrade_berserker } from './upgrade_berserker.ts';
import { curation as upgrade_blood_tribute } from './upgrade_blood_tribute.ts';
import { curation as upgrade_bulletshredimbue } from './upgrade_bulletshredimbue.ts';
import { curation as upgrade_burst_fire } from './upgrade_burst_fire.ts';
import { curation as upgrade_cloaking_device_active } from './upgrade_cloaking_device_active.ts';
import { curation as upgrade_close_quarter_combat } from './upgrade_close_quarter_combat.ts';
import { curation as upgrade_close_range } from './upgrade_close_range.ts';
import { curation as upgrade_colossus } from './upgrade_colossus.ts';
import { curation as upgrade_counterspell } from './upgrade_counterspell.ts';
import { curation as upgrade_dps_aura } from './upgrade_dps_aura.ts';
import { curation as upgrade_enchanted_holsters } from './upgrade_enchanted_holsters.ts';
import { curation as upgrade_fervor } from './upgrade_fervor.ts';
import { curation as upgrade_fury_trance } from './upgrade_fury_trance.ts';
import { curation as upgrade_glass_cannon } from './upgrade_glass_cannon.ts';
import { curation as upgrade_headhunter } from './upgrade_headhunter.ts';
import { curation as upgrade_headshot_booster } from './upgrade_headshot_booster.ts';
import { curation as upgrade_healbuff } from './upgrade_healbuff.ts';
import { curation as upgrade_hollow_point_rounds } from './upgrade_hollow_point_rounds.ts';
import { curation as upgrade_infuser } from './upgrade_infuser.ts';
import { curation as upgrade_intensifying_clip } from './upgrade_intensifying_clip.ts';
import { curation as upgrade_kinetic_sash } from './upgrade_kinetic_sash.ts';
import { curation as upgrade_long_range } from './upgrade_long_range.ts';
import { curation as upgrade_magic_shield } from './upgrade_magic_shield.ts';
import { curation as upgrade_melee_rebuttal } from './upgrade_melee_rebuttal.ts';
import { curation as upgrade_non_player_bonus_sacrifice } from './upgrade_non_player_bonus_sacrifice.ts';
import { curation as upgrade_pristine_emblem } from './upgrade_pristine_emblem.ts';
import { curation as upgrade_regenerating_bullet_shield } from './upgrade_regenerating_bullet_shield.ts';
import { curation as upgrade_self_bubble } from './upgrade_self_bubble.ts';
import { curation as upgrade_sharpshooter } from './upgrade_sharpshooter.ts';
import { curation as upgrade_spellslinger_headshots } from './upgrade_spellslinger_headshots.ts';
import { curation as upgrade_split_shot } from './upgrade_split_shot.ts';
import { curation as upgrade_surging_power } from './upgrade_surging_power.ts';
import { curation as upgrade_tech_overflow } from './upgrade_tech_overflow.ts';

export const items: Record<string, Curation> = {
  upgrade_active_reload,
  upgrade_berserker,
  upgrade_blood_tribute,
  upgrade_bulletshredimbue,
  upgrade_burst_fire,
  upgrade_cloaking_device_active,
  upgrade_close_quarter_combat,
  upgrade_close_range,
  upgrade_colossus,
  upgrade_counterspell,
  upgrade_dps_aura,
  upgrade_enchanted_holsters,
  upgrade_fervor,
  upgrade_fury_trance,
  upgrade_glass_cannon,
  upgrade_headhunter,
  upgrade_headshot_booster,
  upgrade_healbuff,
  upgrade_hollow_point_rounds,
  upgrade_infuser,
  upgrade_intensifying_clip,
  upgrade_kinetic_sash,
  upgrade_long_range,
  upgrade_magic_shield,
  upgrade_melee_rebuttal,
  upgrade_non_player_bonus_sacrifice,
  upgrade_pristine_emblem,
  upgrade_regenerating_bullet_shield,
  upgrade_self_bubble,
  upgrade_sharpshooter,
  upgrade_spellslinger_headshots,
  upgrade_split_shot,
  upgrade_surging_power,
  upgrade_tech_overflow,
};
