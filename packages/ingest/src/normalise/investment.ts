/** Item investment bonuses – spec §5.6. */
import type { Investment } from '@dbm/schema';
import { ItemInvestmentPage, parseRaw } from '../raw/index.ts';

export function normaliseInvestment(raw: unknown): Investment {
  const p = parseRaw('Data:ItemInvestmentData.json', ItemInvestmentPage, raw).ItemInvestments;
  const map = (xs: Array<{ GoldThreshold: number; Bonus: number }>) =>
    xs.map((x) => ({ threshold: x.GoldThreshold, bonus: x.Bonus }));
  return { weapon: map(p.Weapon), spirit: map(p.Spirit), vitality: map(p.Vitality) };
}
