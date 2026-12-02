import { levelAtSouls, walkToSouls } from '@dbm/builds';
import type { BuildInput, CommunityBuild, Dataset } from '@dbm/schema';
import { tierCostsOf, tierPoints, validTierSets } from '../tiers.ts';
import type { Loadout } from './types.ts';

type Abilities = BuildInput['abilities'];

const rank = (s: Abilities[number]): number => (s === 'locked' ? -1 : s);

/**
 * ASSUMPTION(A132): a hero with no community build: the valid tier set (M10) spending the most ability points; ties go to the
 * lowest slot (compared slot by slot from slot 1, unlocked over locked, higher tier first).
 */
export function defaultTiers(dataset: Dataset, heroKey: string, souls: number): Abilities {
  const level = levelAtSouls(dataset.levels, souls);
  const costs = tierCostsOf(dataset, heroKey);
  let best: Abilities = ['locked', 'locked', 'locked', 'locked'];
  let bestPts = -1;
  for (const set of validTierSets(costs, level.abilityPoints, level.abilityUnlocks)) {
    const pts = tierPoints(costs, set);
    let better = pts > bestPts;
    if (pts === bestPts) {
      for (let i = 0; i < 4; i++) {
        const d = rank(set[i]!) - rank(best[i]!);
        if (d !== 0) {
          better = d > 0;
          break;
        }
      }
    }
    if (better) {
      best = set;
      bestPts = pts;
    }
  }
  return best;
}

/**
 * Spec lane-mode §5.1: a partner's or enemy's lane loadout. With a build: the stage walker at `souls`. Without: boons at
 * `souls` (M10), no items, `defaultTiers`. Conditions are the dataset's defaults.
 */
export function laneLoadout(dataset: Dataset, heroKey: string, build: CommunityBuild | null, souls: number): Loadout {
  if (build !== null) {
    const st = walkToSouls(dataset, build, souls);
    return {
      heroKey,
      input: { heroKey, boons: st.boons, abilities: st.abilities, items: st.items, conditions: {} },
      source: { kind: 'build', name: build.name, matches: build.stats?.matches ?? 0 },
    };
  }
  const level = levelAtSouls(dataset.levels, souls);
  return {
    heroKey,
    input: { heroKey, boons: level.boons, abilities: defaultTiers(dataset, heroKey, souls), items: [], conditions: {} },
    source: { kind: 'none' },
  };
}
