/** Escalating Exposure (rev 204445): dealing spirit damage stacks a spirit amp on the target. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, wikiSource } from './batch8-kit.ts';

const STACKS = 'item.upgrade_escalating_exposure.stacks';

export const curation: Curation = {
  source: wikiSource('Escalating_Exposure', 204445),
  damage: [],
  modifiers: [
    // ASSUMPTION(A22): the amp joins the additive pool of the old amp model (the page lists it as an incoming amp, not an instance amp).
    mod('spirit_amp', 'amp_additive', prop('MagicIncreasePerStack'), {
      target: 'enemy',
      scope: 'spirit',
      condition: STACKS,
      citation: 'damage_amplification',
      assumptions: ['A22'],
    }),
  ],
  conditions: [
    {
      kind: 'stacks',
      id: STACKS,
      label: 'Escalating Exposure stacks on the target',
      max: prop('MaxStacks'),
      default: 12,
    },
  ],
  modelNotes:
    'Each stack is the per-stack % from the data; your own spirit damage builds the stacks, so they default to the cap (rate: one stack per proc cooldown, not modelled, so no ramp is stored). ' +
    'The page says the amplified damage is its own instance after the original hit; the ruling models it as an additive amp. ' +
    'A teammate\'s Mystic Vulnerability would not stack with it (this one takes priority), which the calculator cannot see. The innate conditional spirit-resist reduction prop has no tooltip text and is not applied.',
};
