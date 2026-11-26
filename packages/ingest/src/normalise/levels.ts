/** Levels (SoulUnlockData) – spec §5.6. */
import type { Level } from '@dbm/schema';
import { parseRaw, SoulUnlockPage } from '../raw/index.ts';

export function normaliseLevels(raw: unknown): Level[] {
  const page = parseRaw('Data:SoulUnlockData.json', SoulUnlockPage, raw);
  let boons = 0;
  let unlocks = 0;
  let points = 0;
  return page.map((l, level) => {
    if (l.PowerIncrease) boons += 1;
    unlocks += l.AbilityUnlocks ?? 0;
    points += l.AbilityPoints ?? 0;
    return { level, souls: l.RequiredSouls, boons, abilityUnlocks: unlocks, abilityPoints: points };
  });
}
