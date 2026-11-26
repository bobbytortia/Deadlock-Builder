import type { Ability, BuildInput, BuildWarning, Dataset, Level } from '@dbm/schema';

/** M10: level = the highest level whose boons ≤ input boons. */
export function levelFor(dataset: Dataset, boons: number): Level | undefined {
  let best: Level | undefined;
  for (const l of dataset.levels) if (l.boons <= boons && (!best || l.level > best.level)) best = l;
  return best;
}

/** M10: tiers cost 1, 2, 5 ability points; unlocks and points come from the levels table. */
export function abilityWarnings(
  dataset: Dataset,
  input: BuildInput,
  abilities: Array<Ability | undefined>,
): BuildWarning[] {
  const out: BuildWarning[] = [];
  const level = levelFor(dataset, input.boons);
  if (!level) return out;
  const costs = [1, 2, 5];
  let points = 0;
  let unlocks = 0;
  input.abilities.forEach((state, i) => {
    if (state === 'locked') return;
    unlocks++;
    const a = abilities[i];
    for (let t = 0; t < state; t++) points += a?.upgrades[t]?.cost ?? costs[t] ?? 0;
  });
  if (points > level.abilityPoints) {
    out.push({
      code: 'ability_points_exceeded',
      message: `Ability tiers cost ${points} points but level ${level.level} provides ${level.abilityPoints}.`,
    });
  }
  if (unlocks > level.abilityUnlocks) {
    out.push({
      code: 'ability_unlocks_exceeded',
      message: `${unlocks} abilities unlocked but level ${level.level} allows ${level.abilityUnlocks}.`,
    });
  }
  return out;
}
