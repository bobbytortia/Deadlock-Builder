/**
 * Item curation batch 7: damaging actives.
 * Reserved assumption range: A80-A99.
 * Keys must be unique across batches (curation/index.ts throws on a duplicate).
 */
import type { Curation } from '../types.ts';
import { curation as arcticBlast } from './upgrade_arctic_blast.ts';
import { curation as coldFront } from './upgrade_cold_front.ts';
import { curation as discord } from './upgrade_discord.ts';
import { curation as focusLens } from './upgrade_focus_lens.ts';
import { curation as phantomStrike } from './upgrade_phantom_strike.ts';
import { curation as rupture } from './upgrade_rupture.ts';
import { curation as targetedSilence } from './upgrade_targeted_silence.ts';
import { curation as techDamagePulse } from './upgrade_tech_damage_pulse.ts';
import { curation as thermalDetonator } from './upgrade_thermal_detonator.ts';

export const items: Record<string, Curation> = {
  upgrade_thermal_detonator: thermalDetonator,
  upgrade_cold_front: coldFront,
  upgrade_rupture: rupture,
  upgrade_targeted_silence: targetedSilence,
  upgrade_tech_damage_pulse: techDamagePulse,
  upgrade_arctic_blast: arcticBlast,
  upgrade_discord: discord,
  upgrade_phantom_strike: phantomStrike,
  upgrade_focus_lens: focusLens,
};
