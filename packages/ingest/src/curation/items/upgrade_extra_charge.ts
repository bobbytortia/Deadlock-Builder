/** Extra Charge (rev 204452): +1 charge (innate modifier) and flat spirit power for abilities that have charges. Batch 8. */
import type { Curation } from '../types.ts';
import { mod, prop, wikiSource } from './batch8-kit.ts';

export const curation: Curation = {
  source: wikiSource('Extra_Charge', 204452),
  damage: [],
  modifiers: [
    mod('charged_spirit_power', 'spirit_power', prop('BonusSpiritForChargedAbilities'), { appliesTo: { kind: 'charged' }, citation: 'spirit_power' }),
  ],
  conditions: [],
  modelNotes:
    'The extra charge is applied automatically as an innate stat. The flat spirit power applies only to abilities that already have charges (the page: others are unaffected until an upgrade gives them charges). ' +
    'The prop has no unit label in the data and is not in the tooltip text, so it is read as flat spirit power from its label.',
};
