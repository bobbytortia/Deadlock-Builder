import type { Curation } from '../types.ts';
import { headshotProc, source } from './batch6-kit.ts';

/**
 * Headhunter (upgrade_headhunter), wiki page Headhunter rev 204472.
 * Headshot proc: HeadShotBonusDamage (75 + 4 per boon) flat bullet damage on a headshot hit, at most once per AbilityCooldown.
 */


export const curation: Curation = {
  source: source('Headhunter', 204472),
  damage: [
    // ASSUMPTION(A60)
    headshotProc({ id: 'headshot_bonus', label: 'Headshot bonus', citation: 'falloff_range', assumptions: ['A60'] }),
  ],
  modifiers: [
  ],
  conditions: [
  ],
  modelNotes:
    'As Headshot Booster with a larger, boon-scaling bonus (A15 for the boon scale, A60 for flat and no crit). The heal and move speed are not damage. Innate weapon damage % and health are automatic modifiers.',
};
