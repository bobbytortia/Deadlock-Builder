/** Hunter's Aura (rev 205020): an aura lowers nearby enemies' bullet resist; doubled with one enemy hero nearby. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, wikiSource } from './batch8-kit.ts';

const AURA = 'item.upgrade_bullet_armor_reduction_aura.enemies';

export const curation: Curation = {
  source: wikiSource("Hunter's_Aura", 205020),
  damage: [],
  modifiers: [
    // ASSUMPTION(A106): one stacks condition is both the "enemy in range" gate (0) and the doubling (2); one modifier, not two shreds.
    mod('bullet_shred', 'bullet_resist_shred', prop('BulletArmorReduction'), {
      target: 'enemy',
      scope: 'weapon',
      condition: AURA,
      citation: 'damage_resistance',
      assumptions: ['A106'],
    }),
    // Lane mode (spec §5.4): the aura also slows the target's fire rate; same strength gate and doubling as the shred (A106).
    mod('fire_rate_slow', 'enemy_fire_rate_pct', { prop: 'FireRateSlow', negate: true }, {
      target: 'enemy',
      scope: 'all',
      condition: AURA,
      citation: 'items',
      assumptions: ['A106'],
    }),
  ],
  conditions: [
    {
      kind: 'stacks',
      id: AURA,
      label: "Hunter's Aura strength: 2 = one enemy hero in range (doubled), 1 = several, 0 = out of range",
      max: prop('SingleTargetPlayerMultiplier'),
      default: 2,
    },
  ],
  modelNotes:
    'The calculator has one target, so the single-enemy (doubled) case is the default. The page says doubled means a flat double (-20% instead of two -10% stacking to -19%), so this is one modifier times the strength. ' +
    'The radius (affected by ability range per the page) is not used to gate it automatically: a modifier takes one condition, so set the strength to 0 when the target is out of range. ' +
    'The fire rate slow is an enemy stat and does not change your damage. Copies on a team do not stack.',
};
