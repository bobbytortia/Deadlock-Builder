/** Juggernaut (rev 214640): enemies that shoot you have their fire rate slowed. Lane mode (spec §5.4). */
import type { Curation } from '../types.ts';
import { mod, toggle, wikiSource } from './batch8-kit.ts';

const ON = 'item.upgrade_juggernaut.shot_at';

export const curation: Curation = {
  source: wikiSource('Juggernaut', 214640),
  damage: [],
  modifiers: [
    // FireRateSlow is a positive percent, so it is negated. FireRateSlowDuration is not an AbilityDuration, so there is no uptime: it counts as always on while the toggle is on (A127).
    mod('fire_rate_slow', 'enemy_fire_rate_pct', { prop: 'FireRateSlow', negate: true }, { target: 'enemy', scope: 'all', condition: ON, citation: 'items' }),
  ],
  conditions: [toggle(ON, 'The enemy is shooting you (lane mode: Juggernaut slows its fire rate)', true)],
  modelNotes:
    'Tooltip: enemies that shoot you have their Fire Rate slowed. It does not change your damage; lane mode uses it to cut what an enemy deals to you. It only works on enemies shooting the owner, so the toggle defaults on (lane mode assumes every enemy shoots you, A125; the stat is inert for your own damage) and it never crosses to a teammate. The innate resists and health regen are applied automatically.',
};
