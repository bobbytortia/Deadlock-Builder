import { computeTierVariants, measure } from '@dbm/engine';
import type { BuildInput, BuildInputDraft, Dataset, MeasureSpec } from '@dbm/schema';
import type { Problem } from './types.ts';

type Abilities = BuildInput['abilities'];

/**
 * Spec 3 build rules for a final build: known items, no duplicates, at most `slots`, all locks owned, total listed cost within
 * the souls, no item with its own (deep) component, at least `minGreen` green items. The effective-health floor needs the
 * engine, so the caller passes the build's `ehp` (when it has computed it); omitted means "not checked".
 */
export function isFeasible(problem: Problem, items: string[], ehp?: number): boolean {
  const { req, byKey } = problem;
  if (items.length > problem.slots) return false;
  const owned = new Set<string>();
  let cost = 0;
  let greens = 0;
  for (const k of items) {
    const c = byKey[k];
    if (!c || owned.has(k)) return false;
    owned.add(k);
    cost += c.cost;
    if (c.slot === 'vitality') greens++;
  }
  if (cost > req.souls || greens < req.minGreen) return false;
  for (const l of problem.locked) if (!owned.has(l.key)) return false;
  for (const k of items) for (const d of byKey[k]!.componentsDeep) if (owned.has(d)) return false;
  if (req.minEhp !== undefined && ehp !== undefined && ehp < req.minEhp) return false;
  return true;
}

/** M10: tiers cost the data's per-tier ability points; `locked` costs nothing, and unlocks are capped by the level. */
export function validTierSets(dataset: Dataset, heroKey: string, abilityPoints: number, unlocks: number): Abilities[] {
  const costs = [1, 2, 3, 4].map((slot) => {
    const a = dataset.abilities.find((x) => x.heroKey === heroKey && x.slot === slot);
    return [0, ...(a ? a.upgrades.map((u) => u.cost) : [1, 2, 5])];
  });
  const cum = costs.map((c) => {
    const out = [0];
    for (let t = 1; t <= 3; t++) out.push((out[t - 1] ?? 0) + (c[t] ?? 0));
    return out;
  });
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
            pts += cum[i]![s] ?? 0;
          });
          if (un <= unlocks && pts <= abilityPoints) out.push(set);
        }
  return out;
}

/** The engine input for an item set and ability tiers under the problem's boons and settings. */
export function toInput(problem: Problem, items: string[], abilities: Abilities): BuildInputDraft {
  const s = problem.req.settings;
  return { heroKey: problem.req.heroKey, boons: problem.boons, abilities, items, conditions: s.conditions, combat: s.combat, target: s.target };
}

/** The measure's value for each tier set, sharing the item work where the engine allows it. */
function valuesFor(dataset: Dataset, base: BuildInputDraft, spec: MeasureSpec, sets: ReadonlyArray<Abilities>): number[] {
  if (spec.kind === 'fight') return sets.map((abilities) => measure(dataset, { ...base, abilities }, spec));
  return computeTierVariants(dataset, base, sets).map((r) =>
    spec.kind === 'weapon' ? r.summary.weaponSustainedDps + r.summary.procSustainedDps : r.summary.fullComboDamage, // spec 6.1
  );
}

/**
 * Best ability tiers for an item set. `exhaustive` scores every valid tier set (spec 5.2). `greedy` starts with nothing
 * unlocked and repeatedly takes the unlock or next tier with the best gain per ability point (unlocks cost 0.5 points for
 * ranking), stopping when nothing gains; it never beats exhaustive.
 */
export function bestTiers(dataset: Dataset, problem: Problem, items: string[], mode: 'greedy' | 'exhaustive'): { abilities: Abilities; value: number } {
  const spec = problem.req.measure;
  const base = toInput(problem, items, ['locked', 'locked', 'locked', 'locked']);
  if (mode === 'exhaustive') {
    const sets = validTierSets(dataset, problem.req.heroKey, problem.abilityPoints, problem.unlocks);
    const vals = valuesFor(dataset, base, spec, sets);
    let bi = 0;
    vals.forEach((v, i) => {
      if (v > (vals[bi] ?? -Infinity)) bi = i;
    });
    return { abilities: sets[bi]!, value: vals[bi]! };
  }
  const tierCost = (slot: number, t: number): number => {
    const a = dataset.abilities.find((x) => x.heroKey === problem.req.heroKey && x.slot === slot);
    return a?.upgrades[t]?.cost ?? [1, 2, 5][t] ?? 5;
  };
  let cur: Abilities = ['locked', 'locked', 'locked', 'locked'];
  let value = valuesFor(dataset, base, spec, [cur])[0]!;
  let points = problem.abilityPoints;
  let unlocksLeft = problem.unlocks;
  for (;;) {
    const moves: Array<{ set: Abilities; cost: number; pts: number; unlock: boolean }> = [];
    cur.forEach((s, i) => {
      const next = (v: Abilities[number]): Abilities => cur.map((x, j) => (j === i ? v : x)) as Abilities;
      if (s === 'locked') {
        if (unlocksLeft > 0) moves.push({ set: next(0), cost: 0.5, pts: 0, unlock: true });
      } else if (s < 3) {
        const c = tierCost(i + 1, s);
        if (c <= points) moves.push({ set: next((s + 1) as Abilities[number]), cost: c, pts: c, unlock: false });
      }
    });
    if (moves.length === 0) break;
    const vals = valuesFor(dataset, base, spec, moves.map((m) => m.set));
    let bi = -1;
    let bg = 0;
    moves.forEach((m, i) => {
      const g = (vals[i]! - value) / m.cost;
      if (g > bg + 1e-12) {
        bg = g;
        bi = i;
      }
    });
    if (bi < 0) break;
    const m = moves[bi]!;
    cur = m.set;
    value = vals[bi]!;
    points -= m.pts;
    if (m.unlock) unlocksLeft--;
  }
  return { abilities: cur, value };
}
