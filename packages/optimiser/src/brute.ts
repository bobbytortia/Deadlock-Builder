import { effectiveHp } from '@dbm/engine';
import type { Dataset } from '@dbm/schema';
import { bestTiers, isFeasible, toInput } from './feasible.ts';
import type { Problem, Scored } from './types.ts';

export const BRUTE_MAX_CANDIDATES = 12;

/** Exhaustive over item subsets x exhaustive tiers. For tests only: 2^n subsets, so it refuses more than 12 candidates. */
export function bruteForce(dataset: Dataset, problem: Problem): Scored {
  const n = problem.candidates.length;
  if (n > BRUTE_MAX_CANDIDATES) throw new Error(`bruteForce is for tests: ${n} candidates is more than ${BRUTE_MAX_CANDIDATES}`);
  const lockedKeys = problem.locked.map((c) => c.key);
  let best: Scored | null = null;
  for (let mask = 0; mask < 1 << n; mask++) {
    const items = [...lockedKeys, ...problem.candidates.filter((_, i) => (mask >> i) & 1).map((c) => c.key)];
    if (!isFeasible(problem, items)) continue;
    const { abilities, value } = bestTiers(dataset, problem, items, 'exhaustive');
    const ehp = effectiveHp(dataset, toInput(problem, items, abilities), problem.req.bulletShare).ehp;
    if (!isFeasible(problem, items, ehp)) continue;
    if (best === null || value > best.value) best = { items, abilities, value, ehp };
  }
  if (best === null) throw new Error('no feasible build');
  return best;
}
