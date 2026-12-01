/** Crushing Fists (rev 204432): heavy melee bonus plus a stacking bullet-resist debuff from melee. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, wikiSource } from './batch8-kit.ts';

const STACKS = 'item.upgrade_crushing_fists.stacks';

export const curation: Curation = {
  source: wikiSource('Crushing_Fists', 204432),
  damage: [],
  modifiers: [
    // ASSUMPTION(A23): heavy melee % adds to melee damage % for the heavy melee source only.
    mod('heavy_melee', 'heavy_melee_damage_pct', prop('BonusHeavyMeleeDamage'), { scope: 'melee', assumptions: ['A23'] }),
    // ASSUMPTION(A100): the debuff sits at the stack cap for all weapon damage in the combo, and stays there after the stun.
    mod('bullet_shred', 'bullet_resist_shred', prop('BulletResistReduction'), {
      target: 'enemy',
      scope: 'weapon',
      condition: STACKS,
      citation: 'damage_resistance',
      assumptions: ['A100'],
    }),
  ],
  conditions: [
    {
      kind: 'stacks',
      id: STACKS,
      label: 'Crushing Fists debuff stacks on the target',
      max: prop('MaxStacks'),
      default: 6,
    },
  ],
  modelNotes:
    'Heavy melee bonus counts once per combo (PA6). Each stack of the bullet-resist debuff is the data value; stacks are built by your own melee, so they default to the cap. ' +
    'Heavy melee adding two stacks (HeavyMeleeMultiplier) only changes how fast the cap is reached and is not modelled. The ammo restored by melee and the stun are not damage and are not modelled.',
};
