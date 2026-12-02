/** Melee Charge (rev 204496): the next heavy melee deals more damage. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, wikiSource } from './batch8-kit.ts';

export const curation: Curation = {
  source: wikiSource('Melee_Charge', 204496),
  damage: [],
  modifiers: [
    // ASSUMPTION(A23): heavy melee % adds to melee damage % for the heavy melee source only.
    mod('heavy_melee', 'heavy_melee_damage_pct', prop('BonusHeavyMeleeDamage'), { scope: 'melee', assumptions: ['A23'] }),
  ],
  conditions: [],
  modelNotes:
    'The unique passive raises heavy melee damage once per cooldown; the calculator counts one heavy melee per combo. ' +
    'The innate melee damage % and bullet resist are applied automatically. Abilities that scale with heavy melee get it too, through the heavy melee figure they read (M54), ' +
    'on every cast: an over-count when the ability is cast more often than the bonus recharges (A160).',
};
