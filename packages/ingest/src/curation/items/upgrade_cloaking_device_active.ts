import type { Curation } from '../types.ts';
import { cid, modifier, prop, source, toggle } from './batch6-kit.ts';

/**
 * Shadow Weave (upgrade_cloaking_device_active), wiki page Shadow_Weave rev 222386.
 * Toggle buff: AmbushBonusWeaponDamage weapon damage % and AmbushBonusTechPower flat spirit power after stealth (default on, full ambush).
 */
const K = 'upgrade_cloaking_device_active';

export const curation: Curation = {
  source: source('Shadow_Weave', 222386),
  damage: [],
  modifiers: [
    // ASSUMPTION(A65)
    modifier({ id: 'shadow_weave_weapon_damage', stat: 'weapon_damage_pct', value: prop('AmbushBonusWeaponDamage'), scope: 'weapon', condition: cid(K, 'ambush'), citation: 'weapon_damage', assumptions: ['A65'] }),
    // ASSUMPTION(A65)
    modifier({ id: 'shadow_weave_spirit_power', stat: 'spirit_power', value: prop('AmbushBonusTechPower'), scope: 'all', condition: cid(K, 'ambush'), citation: 'spirit_power', assumptions: ['A65'] }),
  ],
  conditions: [
    toggle(K, 'ambush', 'Ambush bonus at full build-up (assumes active)', true),
  ],
  modelNotes:
    'The 50% applies to weapon damage and the spirit power is a flat +25 (gate ruling). The page says the bonus grows gradually and is full after 6 s (AmbushBuildUpDuration); the default is the full bonus, and it lasts AmbushDuration (A65).',
};
