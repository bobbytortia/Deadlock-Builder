/** Quicksilver Reload (rev 204516): the imbued ability's first damaging hit adds spirit damage; fire rate buff. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, spiritProc, toggle, wikiSource } from './batch8-kit.ts';

const BUFF = 'item.upgrade_quick_silver.buff';

export const curation: Curation = {
  source: wikiSource('Quicksilver_Reload', 204516),
  damage: [
    // ASSUMPTION(A101): one charged bonus per combo; the imbued ability's first hit carries it.
    spiritProc('damage', 'Charged spirit damage', prop('Damage'), null, ['A101']),
  ],
  modifiers: [
    mod('fire_rate', 'fire_rate_pct', prop('BonusFireRate'), { scope: 'bullet', condition: BUFF, assumptions: ['A101'] }),
  ],
  conditions: [toggle(BUFF, 'Quicksilver fire rate buff active', true)],
  modelNotes:
    'A charge-up item: it is not shortened by cooldown reduction. The bonus spirit damage is counted once per combo. ' +
    'The instant reload and the fixed 12 s buff window are not modelled; the fire rate buff is on by default (self-triggered, PA4).',
};
