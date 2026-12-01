/** Cheat Death (rev 214664): death immunity after a lethal hit, but you deal less damage while it lasts. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, toggle, wikiSource } from './batch8-kit.ts';

const ON = 'item.upgrade_cheat_death.immune';

export const curation: Curation = {
  source: wikiSource('Cheat_Death', 214664),
  damage: [],
  modifiers: [
    // ASSUMPTION(A22): a negative additive amp on the damage you deal stands in for the outgoing-damage reduction (as Cursed Relic).
    mod('outgoing_penalty', 'amp_additive', prop('DeathImmunityDamageReduction'), {
      target: 'enemy',
      scope: 'all',
      condition: ON,
      citation: 'damage_amplification',
      assumptions: ['A22'],
    }),
  ],
  conditions: [toggle(ON, 'Cheat Death death immunity active (cuts your damage)', false)],
  modelNotes:
    'It needs a lethal hit and is a penalty to your damage, so it is off by default (PA4). The value is a percentage. ' +
    'The healing reduction and the immunity itself are not damage and are not modelled.',
};
