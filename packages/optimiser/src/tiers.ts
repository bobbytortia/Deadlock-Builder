import type { BuildInput, Dataset } from '@dbm/schema';

type Abilities = BuildInput['abilities'];
type TierCosts = ReadonlyArray<readonly [number, number, number]>;

/** Ability-point cost of tiers 1..3 per slot (M10), from the hero's ability upgrades; a missing ability costs 1, 2, 5. */
export function tierCostsOf(dataset: Dataset, heroKey: string): Array<[number, number, number]> {
  return [1, 2, 3, 4].map((slot) => {
    const a = dataset.abilities.find((x) => x.heroKey === heroKey && x.slot === slot);
    return [a?.upgrades[0].cost ?? 1, a?.upgrades[1].cost ?? 2, a?.upgrades[2].cost ?? 5] as [number, number, number];
  });
}

/** Ability points a tier set spends: cumulative per ability (tier 1, then 2, then 3); `locked` and tier 0 spend none. */
export function tierPoints(tierCosts: TierCosts, set: Abilities): number {
  let pts = 0;
  set.forEach((s, i) => {
    if (s === 'locked') return;
    const [a, b, c] = tierCosts[i] ?? [0, 0, 0];
    pts += [0, a, a + b, a + b + c][s] ?? 0;
  });
  return pts;
}

/**
 * The tie-break between two tier sets of exactly equal value: negative when `a` is preferred. More unlocked abilities first,
 * then more ability points spent, then 0 (the caller's stable order). A player levels up anyway, so among builds the measure
 * can't tell apart, the one that unlocks and spends more is the one to show. Only ever applied to exact ties, so it never
 * changes a value, a bound or a proof.
 */
export function preferTiers(tierCosts: TierCosts, a: Abilities, b: Abilities): number {
  const unlocked = (s: Abilities): number => s.filter((x) => x !== 'locked').length;
  return unlocked(b) - unlocked(a) || tierPoints(tierCosts, b) - tierPoints(tierCosts, a);
}

/**
 * M10: every ability-tier set whose tier costs (cumulative per ability: tier 1, then 2, then 3) fit the ability points and
 * whose unlocked count fits the unlocks. `locked` costs nothing. Any subset of abilities may be unlocked (the levels table
 * gives counts only).
 */
export function validTierSets(tierCosts: TierCosts, abilityPoints: number, unlocks: number): Abilities[] {
  const out: Abilities[] = [];
  const states: Abilities[number][] = ['locked', 0, 1, 2, 3];
  for (const a of states)
    for (const b of states)
      for (const c of states)
        for (const d of states) {
          const set: Abilities = [a, b, c, d];
          const un = set.filter((s) => s !== 'locked').length;
          if (un <= unlocks && tierPoints(tierCosts, set) <= abilityPoints) out.push(set);
        }
  return out;
}

const tierRank = (s: Abilities[number]): number => (s === 'locked' ? -1 : s);

/**
 * The tier sets no other set in `sets` dominates: a set is dominated when another one is at least as high in every slot
 * (locked < 0 < 1 < 2 < 3). Order kept. Lane mode searches only these (A133).
 */
export function nonDominatedTierSets(sets: ReadonlyArray<Abilities>): Abilities[] {
  return sets.filter((a) => !sets.some((b) => b !== a && b.every((x, i) => tierRank(x) >= tierRank(a[i]!))));
}
