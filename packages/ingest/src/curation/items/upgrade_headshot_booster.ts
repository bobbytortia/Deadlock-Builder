import type { Curation } from '../types.ts';
import { headshotProc, source } from './batch6-kit.ts';

/**
 * Headshot Booster (upgrade_headshot_booster), wiki page Headshot_Booster rev 204468.
 * Headshot proc: HeadShotBonusDamage flat bullet damage on a headshot hit, at most once per AbilityCooldown.
 */


export const curation: Curation = {
  source: source('Headshot_Booster', 204468),
  damage: [
    // ASSUMPTION(A60)
    headshotProc({ id: 'headshot_bonus', label: 'Headshot bonus', citation: 'falloff_range', assumptions: ['A60'] }),
  ],
  modifiers: [
  ],
  conditions: [
  ],
  modelNotes:
    'A headshot proc: a flat bonus after falloff (the page says the bonus follows damage falloff), no crit, not scaled by weapon damage % or additive amps (A60). It only fires on headshots, so the rate is hits per second x headshot rate, capped at 1 per cooldown (A11). Only works on heroes; with shotguns the centre pellet must headshot (page). Innate health is an automatic modifier.',
};
