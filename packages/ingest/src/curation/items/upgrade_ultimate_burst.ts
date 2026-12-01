/** Lightning Scroll (rev 230392): after a delay, ultimate damage stuns and adds spirit damage, once per target per ultimate. Batch 8. */
import type { Curation } from '../types.ts';
import { prop, spiritProc, toggle, wikiSource } from './batch8-kit.ts';

const ON = 'item.upgrade_ultimate_burst.ult_cast';

export const curation: Curation = {
  source: wikiSource('Lightning_Scroll', 230392),
  damage: [
    // ASSUMPTION(A102): one proc per combo, on the ultimate's hit; multi-shot ultimates count once.
    spiritProc('damage', 'Delayed spirit damage', prop('Damage'), ON, ['A102'], { ultimateOnly: true }), // M36: only with an unlocked, damaging ultimate
  ],
  modifiers: [],
  conditions: [toggle(ON, 'Your ultimate is cast in the combo', true)],
  modelNotes:
    'Bonus spirit damage fires once per target per ultimate, so the combo counts it once, and only when an unlocked ultimate deals damage (M36). It has no sustained figure (the engine gives ability-damage procs none). ' +
    'Assassinate-style ultimates where every shot is its own ultimate are not counted per shot. The stun and slow are not damage and are not modelled.',
};
