/** Suppressor (rev 204562): your spirit damage to an enemy lowers its fire rate. Lane mode (spec §5.4). */
import type { Curation } from '../types.ts';
import { mod, toggle, wikiSource } from './batch8-kit.ts';

const ON = 'item.upgrade_suppressor.active';

export const curation: Curation = {
  source: wikiSource('Suppressor', 204562),
  damage: [],
  modifiers: [
    // FireRateSlow is a positive percent, so it is negated. AbilityDuration (4.5 s) is the debuff length; there is no cooldown prop, so it counts as always on while the toggle is on (A127).
    mod('fire_rate_slow', 'enemy_fire_rate_pct', { prop: 'FireRateSlow', negate: true }, { target: 'enemy', scope: 'all', condition: ON, citation: 'items' }),
  ],
  conditions: [toggle(ON, 'Suppressor is slowing the target (lane mode: you deal it spirit damage)', true)],
  modelNotes:
    'Tooltip: when you deal Spirit Damage to enemies you also reduce their Fire Rate. It does not change your damage; lane mode uses it to cut what the target deals. It needs your own spirit damage to land; the toggle defaults on because lane mode expects the owner to deal spirit damage (PA4, as Rusted Barrel) and the stat is inert for your own damage. The innate spirit power and bullet resist are applied automatically.',
};
