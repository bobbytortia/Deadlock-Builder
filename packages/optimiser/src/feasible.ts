import { computeTierVariants, measure } from '@dbm/engine';
import type { BuildInput, BuildInputDraft, Dataset, MeasureSpec } from '@dbm/schema';
import { deepComponents, slotsFor } from './problem.ts';
import { preferTiers } from './tiers.ts';
import type { OptimiseRequest, Problem } from './types.ts';

type Abilities = BuildInput['abilities'];

/**
 * Search-space feasibility of a final build: every item must be one the search knows (a candidate or a lock, so items the
 * pruning dropped are rejected here), no duplicates, at most `slots`, all locks owned, total listed cost within the souls,
 * no item with its own (deep) component, at least `minGreen` greens. The effective-health floor needs the engine, so the
 * caller passes the build's `ehp` (omitted means "not checked"). For a legal-build check independent of pruning use
 * `isLegalBuild`.
 */
export function isSearchFeasible(problem: Problem, items: string[], ehp?: number): boolean {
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

/**
 * Dataset-level legality (spec 3), independent of pruning: items exist in the dataset, no duplicates, at most the slots for the
 * souls, total cost within the souls, no item with its own (deep) component, at least `minGreen` greens, every lock owned, and
 * `minEhp` when `ehp` is given. Excludes and the unmodelled status are search restrictions, not legality, so they are not
 * checked (a user's build may contain them).
 */
export function isLegalBuild(dataset: Dataset, req: OptimiseRequest, items: string[], ehp?: number): boolean {
  if (items.length > slotsFor(req.souls)) return false;
  const byKey = new Map(dataset.items.map((i) => [i.key, i] as const));
  const deep = deepComponents(byKey);
  const owned = new Set<string>();
  let cost = 0;
  let greens = 0;
  for (const k of items) {
    const it = byKey.get(k);
    if (!it || owned.has(k)) return false;
    owned.add(k);
    cost += it.cost;
    if (it.slot === 'vitality') greens++;
  }
  if (cost > req.souls || greens < req.minGreen) return false;
  for (const l of req.locks) if (!owned.has(l)) return false;
  for (const k of items) for (const d of deep(k)) if (owned.has(d)) return false;
  if (req.minEhp !== undefined && ehp !== undefined && ehp < req.minEhp) return false;
  return true;
}

/**
 * True only when Node's `process` is visible and `NODE_ENV` is set to something other than `production` (vitest sets
 * `test`). Unset `NODE_ENV` (a plain `node` script) and the browser bundle and worker (no `process`) leave it off, so the guard
 * never throws in the web app.
 */
const CHECKS = ((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.NODE_ENV ?? 'production') !== 'production';

/**
 * The engine input for an item set and ability tiers under the problem's boons and settings. Every optimiser evaluation goes
 * through here. When `CHECKS` is on (tests) it throws on more items than the problem's slots: the engine would silently keep only
 * the first 12, so such a value is the value of another build (review 2026-12-02, section 3, finding 1).
 */
export function toInput(problem: Problem, items: string[], abilities: Abilities): BuildInputDraft {
  if (CHECKS && items.length > problem.slots) throw new Error(`Optimiser bug: ${items.length} items evaluated with ${problem.slots} slots.`);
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
 * Best ability tiers for an item set. `exhaustive` scores every valid tier set (spec 5.2); among sets of exactly the best
 * value it takes the one with the most unlocks, then the most points (`preferTiers`). `greedy` starts with nothing
 * unlocked and repeatedly takes the unlock or next tier with the best gain per ability point (unlocks cost 0.5 points for
 * ranking), stopping when nothing gains; it never beats exhaustive.
 */
export function bestTiers(dataset: Dataset, problem: Problem, items: string[], mode: 'greedy' | 'exhaustive'): { abilities: Abilities; value: number } {
  const spec = problem.req.measure;
  const base = toInput(problem, items, ['locked', 'locked', 'locked', 'locked']);
  if (mode === 'exhaustive') {
    const sets = problem.tierSets;
    const vals = valuesFor(dataset, base, spec, sets);
    let bi = 0;
    // an exact tie keeps the value and prefers more unlocks, then more points (final review I3)
    vals.forEach((v, i) => {
      const b = vals[bi] ?? -Infinity;
      if (v > b || (v === b && preferTiers(problem.tierCosts, sets[i]!, sets[bi]!) < 0)) bi = i;
    });
    return { abilities: sets[bi]!, value: vals[bi]! };
  }
  const tierCost = (slot: number, t: number): number => problem.tierCosts[slot - 1]?.[t] ?? 5;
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
