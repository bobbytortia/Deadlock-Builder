/** Echo Shard (rev 204443): the active resets the imbued non-ultimate ability, a second cast in the combo. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, num, slotCond, toggle, wikiSource } from './batch8-kit.ts';

const USED = 'item.upgrade_ability_power_shard.used';
const SLOT = 'item.upgrade_ability_power_shard.slot';

export const curation: Curation = {
  source: wikiSource('Echo_Shard', 204443),
  damage: [],
  modifiers: [
    // ASSUMPTION(A26): one full extra cast of the imbued ability. The modifier's stat and value are not used (M31).
    mod('second_cast', 'spirit_power', num(0), {
      condition: USED,
      appliesTo: { kind: 'slot_condition', condition: SLOT },
      extraCast: true,
      assumptions: ['A26'],
    }),
  ],
  conditions: [toggle(USED, 'Echo Shard used in combo', false), slotCond(SLOT, 'Imbued ability (slot, not the ultimate)', 1, true)],
  modelNotes:
    'Treated like Refresher for the imbued ability: a toggle adds one more cast of it to the combo, off by default. Sustained adds that cast divided by the item cooldown. ' +
    'The item cooldown also grows by the imbued ability\'s cooldown (ImbuedCooldownMultiplier is a percent); that growth is not modelled (A26). ' +
    'The tooltip says "imbued non-ultimate ability", so the slot condition allows 1-3 only. For charged abilities it restores only one charge, which the single extra cast already matches.',
};
