/** Mystic Reverb (rev 245086): the imbued ability marks the first hero hit; after a delay a % of that hit explodes. Batch 8. */
import type { Curation } from '../types.ts';
import { prop, slotCond, spiritProc, wikiSource } from './batch8-kit.ts';

const SLOT = 'item.upgrade_mystic_reverb.slot';

export const curation: Curation = {
  source: wikiSource('Mystic_Reverb', 245086),
  damage: [
    {
      // ASSUMPTION(A25): fires once per qualifying cast and, with a cooldown, once per combo.
      // ASSUMPTION(A30): the triggering hit is the imbued slot's hit (the item has an ability_slot condition).
      // ASSUMPTION(A105): MinimumDamage is the trigger threshold.
      ...spiritProc('reverb', 'Delayed explosion', prop('TechDamagePercent'), null, ['A25', 'A30', 'A105'], {
        amountPctOfHit: prop('TechDamagePercent'),
        amountPctOf: 'hit',
        cooldown: prop('AbilityCooldown'),
        minTriggerDamage: prop('MinimumDamage'),
      }),
      citation: 'damage_amplification',
    },
  ],
  modifiers: [],
  conditions: [slotCond(SLOT, 'Imbued ability (slot)')],
  modelNotes:
    'The explosion is a % of the imbued ability\'s first hit, measured before mitigation and then mitigated by spirit resist. It uses only the first damage instance and ignores pure damage. ' +
    'MinimumDamage is read as the trigger threshold (A105, not on the page). MaxHealthDamage is not used: neither the page nor the tooltip explains it. ' +
    'Damage to enemies around the target, the imbued lifesteal and the slow are not modelled. Approximate.',
};
