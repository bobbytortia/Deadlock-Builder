import type { BuildInput } from '@dbm/schema';

type Abilities = BuildInput['abilities'];

/**
 * M10: every ability-tier set whose tier costs (cumulative per ability: tier 1, then 2, then 3) fit the ability points and
 * whose unlocked count fits the unlocks. `locked` costs nothing. Any subset of abilities may be unlocked (the levels table
 * gives counts only).
 */
export function validTierSets(tierCosts: ReadonlyArray<readonly [number, number, number]>, abilityPoints: number, unlocks: number): Abilities[] {
  const cum = tierCosts.map(([a, b, c]) => [0, a, a + b, a + b + c]);
  const out: Abilities[] = [];
  const states: Abilities[number][] = ['locked', 0, 1, 2, 3];
  for (const a of states)
    for (const b of states)
      for (const c of states)
        for (const d of states) {
          const set: Abilities = [a, b, c, d];
          let pts = 0;
          let un = 0;
          set.forEach((s, i) => {
            if (s === 'locked') return;
            un++;
            pts += cum[i]?.[s] ?? 0;
          });
          if (un <= unlocks && pts <= abilityPoints) out.push(set);
        }
  return out;
}
