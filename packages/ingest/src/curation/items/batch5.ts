/**
 * Item curation batch 5: procs, build-ups, percent-health.
 * Reserved assumption range: A40-A59.
 * Keys must be unique across batches (curation/index.ts throws on a duplicate).
 *
 * Not registered: upgrade_spirit_burn. Its trigger is spirit damage dealt to one enemy within a window (an accumulated
 * total), but the engine's ability-damage trigger (M27) only compares one ability hit with the threshold.
 */
import type { Curation } from '../types.ts';
import { curation as upgrade_acolytes_glove } from './upgrade_acolytes_glove.ts';
import { curation as upgrade_aprounds } from './upgrade_aprounds.ts';
import { curation as upgrade_capacitor } from './upgrade_capacitor.ts';
import { curation as upgrade_chain_lightning } from './upgrade_chain_lightning.ts';
import { curation as upgrade_crackshot } from './upgrade_crackshot.ts';
import { curation as upgrade_critshot } from './upgrade_critshot.ts';
import { curation as upgrade_express_shot } from './upgrade_express_shot.ts';
import { curation as upgrade_magic_burst } from './upgrade_magic_burst.ts';
import { curation as upgrade_magic_shock } from './upgrade_magic_shock.ts';
import { curation as upgrade_ricochet } from './upgrade_ricochet.ts';
import { curation as upgrade_siphon_bullets } from './upgrade_siphon_bullets.ts';
import { curation as upgrade_spirit_snatch } from './upgrade_spirit_snatch.ts';
import { curation as upgrade_toxic_bullets } from './upgrade_toxic_bullets.ts';
import { curation as upgrade_weapon_backstabber } from './upgrade_weapon_backstabber.ts';

export const items: Record<string, Curation> = {
  upgrade_acolytes_glove,
  upgrade_aprounds,
  upgrade_capacitor,
  upgrade_chain_lightning,
  upgrade_crackshot,
  upgrade_critshot,
  upgrade_express_shot,
  upgrade_magic_burst,
  upgrade_magic_shock,
  upgrade_ricochet,
  upgrade_siphon_bullets,
  upgrade_spirit_snatch,
  upgrade_toxic_bullets,
  upgrade_weapon_backstabber,
};
