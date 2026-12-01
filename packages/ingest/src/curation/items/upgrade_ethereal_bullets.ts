/** Mercurial Magnum (rev 204498): Quicksilver's effect, plus bullets add spirit damage as a % of base bullet damage. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, spiritProc, toggle, wikiSource } from './batch8-kit.ts';

const BUFF = 'item.upgrade_ethereal_bullets.buff';

export const curation: Curation = {
  source: wikiSource('Mercurial_Magnum', 204498),
  damage: [
    // ASSUMPTION(A101): one charged bonus per combo.
    spiritProc('damage', 'Charged spirit damage', prop('Damage'), null, ['A101']),
    {
      ...spiritProc('bullets', 'Bonus spirit damage on bullets', prop('BulletsBonusMagicDamage'), BUFF, ['A30', 'A103'], {
        trigger: 'bullet',
        amountPctOfHit: prop('BulletsBonusMagicDamage'),
        amountPctOf: 'base_bullet',
      }),
      citation: 'damage_amplification',
    },
  ],
  modifiers: [mod('fire_rate', 'fire_rate_pct', prop('BonusFireRate'), { scope: 'bullet', condition: BUFF, assumptions: ['A101'] })],
  conditions: [toggle(BUFF, 'Mercurial Magnum buff active (until your next reload)', true)],
  modelNotes:
    'A charge-up item: not shortened by cooldown reduction. The bullet bonus is a % (growing with spirit power) of the hero base bullet damage, always at full value regardless of charge. ' +
    'Per A103 it is counted on every bullet, although the page ends it at your next reload; the real sustained figure is lower. ' +
    'Base bullet damage ignores the spirit-scaled bullet damage of three heroes, as the page says. The instant reload is not modelled.',
};
