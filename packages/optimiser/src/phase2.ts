import { computeTierVariants, effectiveHp, measure } from '@dbm/engine';
import type { BuildInput, Dataset } from '@dbm/schema';
import { boundWith as rawBound, compatible, prepareBound } from './bound.ts';
import type { BoundPrep } from './bound.ts';
import { bestTiers, isSearchFeasible, toInput } from './feasible.ts';
import { preferTiers } from './tiers.ts';
import type { Problem, Scored } from './types.ts';

type Abilities = BuildInput['abilities'];

export interface Phase2Options {
  /** Time budget in milliseconds from the call. */
  deadlineMs: number;
  onProgress?(evaluated: number, best: Scored): void;
  /** Checked between nodes: once aborted, phase 2 returns its best so far (not proven). */
  signal?: AbortSignal;
  /** Reuse a prepared bound (the orchestrator shares one between calls). */
  prep?: BoundPrep;
  /** Clock in milliseconds, read for the deadline and the progress cadence. Defaults to `performance.now`; tests inject one. */
  now?: () => number;
}

export interface Phase2Result {
  best: Scored;
  /** True when every branch was explored or pruned: no feasible build beats `best` (spec 5.3). */
  proven: boolean;
  /** An upper bound on every feasible build's measure: `best.value` when proven, else the largest open bound. */
  bound: number;
  /** Measure evaluations performed (exact item sets scored with every tier set count once per tier set). */
  evaluated: number;
  /** Up to 5 distinct item sets scored exactly, best first (the best included). */
  top: Scored[];
}

interface Node {
  P: string[];
  /** Next index into the candidate order; candidates before it that are not in P are excluded. */
  idx: number;
  /** The parent's bound: what this node is worth until it is bounded itself. */
  ub: number;
}

const REL = 1e-9;

/** NaN → +∞ (a value that is not a number is no bound). */
const sane = (u: number): number => (Number.isNaN(u) ? Infinity : u);

/**
 * The exact value of an item set under the problem: the best tier set (spec 5.2), and under `minEhp` the best tier set whose
 * effective health meets it. Null when no tier set is feasible.
 */
export function exactScore(dataset: Dataset, problem: Problem, items: string[]): Scored | null {
  const req = problem.req;
  if (req.minEhp === undefined) {
    const t = bestTiers(dataset, problem, items, 'exhaustive');
    const ehp = effectiveHp(dataset, toInput(problem, items, t.abilities), req.bulletShare).ehp;
    return { items: [...items], abilities: t.abilities, value: t.value, ehp };
  }
  const spec = req.measure;
  const base = toInput(problem, items, ['locked', 'locked', 'locked', 'locked']);
  const vals = spec.kind === 'fight'
    ? problem.tierSets.map((a) => measure(dataset, { ...base, abilities: a }, spec))
    : computeTierVariants(dataset, base, problem.tierSets).map((r) => (spec.kind === 'weapon' ? r.summary.weaponSustainedDps + r.summary.procSustainedDps : r.summary.fullComboDamage));
  const byValue = byValueDesc(problem, vals);
  for (const { a, v } of byValue) {
    const ehp = effectiveHp(dataset, { ...base, abilities: a }, req.bulletShare).ehp;
    if (ehp >= req.minEhp) return { items: [...items], abilities: a, value: v, ehp };
  }
  return null;
}
/**
 * Tier sets by value, highest first; exact ties put the set with more unlocks, then more points, first (final review I3).
 * Only exact ties are reordered, so the first set meeting minEhp has the same value as before.
 */
function byValueDesc(problem: Problem, vals: number[]): Array<{ a: Abilities; v: number }> {
  return problem.tierSets
    .map((a, i) => ({ a, v: vals[i]! }))
    .sort((x, y) => y.v - x.v || (x.v === y.v ? preferTiers(problem.tierCosts, x.a, y.a) : 0));
}
const TOP = 5;
/** Time allowed after the deadline to bound the open nodes for the reported gap. */
const REFINE_MS = 150;
/** Progress is reported at least this often while phase 2 runs (UI review E2), not only when a better build is found. */
const PROGRESS_MS = 200;

/**
 * Phase 2 (spec 4, 5.3): depth-first branch-and-bound over include/exclude decisions in a fixed candidate order, pruning
 * every node whose M40 bound cannot beat the incumbent. Each new item set is scored exactly (exhaustive tiers) only when
 * its own tier-relaxed bound can beat the incumbent. Deterministic for a given deadline outcome.
 */
export function phase2(dataset: Dataset, problem: Problem, incumbentIn: Scored, opts: Phase2Options): Phase2Result {
  const clock = opts.now ?? ((): number => performance.now());
  const t0 = clock();
  const stop = (): boolean => clock() - t0 >= opts.deadlineMs || opts.signal?.aborted === true;
  const prep = opts.prep ?? prepareBound(dataset, problem);
  const req = problem.req;
  // Gate finding I1: a NaN bound is no bound. It counts as +∞, so it never prunes (`beats(NaN)` would be false).
  const boundWith = (...a: Parameters<typeof rawBound>): number => sane(rawBound(...a));
  // Gate finding I2: the incumbent's value is re-measured under this request (exhaustive tiers, minEhp), so a value carried
  // over from other settings can neither prune the search nor be reported. An incumbent that is not search-feasible must not
  // prune anything: it starts at −∞ and is returned only if nothing is found.
  const rescored = isSearchFeasible(problem, incumbentIn.items) ? exactScore(dataset, problem, incumbentIn.items) : null;
  const incumbent: Scored = rescored ?? incumbentIn;
  const incumbentOk = rescored !== null;
  let best: Scored = incumbentOk ? incumbent : { ...incumbent, value: -Infinity };
  let evaluated = incumbentOk ? problem.tierSets.length : 0;
  const top = new Map<string, Scored>();
  const keyOf = (items: string[]): string => [...items].sort().join(',');
  const remember = (s: Scored): void => {
    const k = keyOf(s.items);
    const old = top.get(k);
    if (!old || s.value > old.value) top.set(k, s);
  };
  if (incumbentOk) remember(incumbent);
  // progress: on every better build, and otherwise at most PROGRESS_MS apart (one clock read per node, which `stop` does anyway)
  let lastTick = clock();
  const tick = (force = false): void => {
    const now = clock();
    if (!force && now - lastTick < PROGRESS_MS) return;
    lastTick = now;
    if (best.value > -Infinity) opts.onProgress?.(evaluated, best);
  };
  const beats = (u: number): boolean => (best.value === -Infinity ? u > -Infinity : u > best.value + REL * Math.max(1, Math.abs(best.value)));

  if (!prep.ok) {
    // M40.1 failed: no bound, so nothing can be proven; the incumbent stands.
    return { best: incumbent, proven: false, bound: Infinity, evaluated, top: [incumbent] };
  }

  const locked = problem.locked.map((c) => c.key);
  const rootR = compatible(problem, locked);
  // Candidate order: the incumbent's items first, then by the bound each one reaches alone (largest first).
  const inInc = new Set(incumbent.items);
  const single = new Map<string, number>();
  for (const k of rootR) {
    single.set(k, inInc.has(k) ? Infinity : stop() ? 0 : boundWith(prep, locked, [k]));
    tick();
  }
  const order = [...rootR].sort((a, b) => (single.get(b)! - single.get(a)!) || (problem.byKey[a]!.cost - problem.byKey[b]!.cost) || a.localeCompare(b));
  const pos = new Map(order.map((k, i) => [k, i] as const));

  const scored = new Set<string>();
  /** Exact value of an item set: the best tier set (spec 5.2) that meets minEhp. */
  const score = (items: string[]): void => {
    const k = keyOf(items);
    if (scored.has(k) || !isSearchFeasible(problem, items)) return;
    scored.add(k);
    if (!beats(boundWith(prep, items, [], best.value))) return;
    let choice: { abilities: Abilities; value: number; ehp: number } | null = null;
    if (req.minEhp === undefined) {
      const t = bestTiers(dataset, problem, items, 'exhaustive');
      evaluated += problem.tierSets.length;
      choice = { ...t, ehp: effectiveHp(dataset, toInput(problem, items, t.abilities), req.bulletShare).ehp };
    } else {
      const spec = req.measure;
      const base = toInput(problem, items, ['locked', 'locked', 'locked', 'locked']);
      const vals = spec.kind === 'fight'
        ? problem.tierSets.map((a) => measure(dataset, { ...base, abilities: a }, spec))
        : computeTierVariants(dataset, base, problem.tierSets).map((r) => (spec.kind === 'weapon' ? r.summary.weaponSustainedDps + r.summary.procSustainedDps : r.summary.fullComboDamage));
      evaluated += problem.tierSets.length;
      const byValue = byValueDesc(problem, vals);
      for (const { a, v } of byValue) {
        if (!beats(v)) break; // nothing below can improve the incumbent
        const ehp = effectiveHp(dataset, { ...base, abilities: a }, req.bulletShare).ehp;
        if (ehp >= req.minEhp) { choice = { abilities: a, value: v, ehp }; break; }
      }
    }
    if (choice === null || !isSearchFeasible(problem, items, choice.ehp)) return;
    const s: Scored = { items: [...items], abilities: choice.abilities, value: choice.value, ehp: choice.ehp };
    remember(s);
    if (s.value > best.value) {
      best = s;
      tick(true);
    }
  };

  const stack: Node[] = [{ P: locked, idx: 0, ub: Infinity }];
  let cutShort = false;
  let openMax = -Infinity;
  score(locked);
  while (stack.length > 0) {
    tick();
    if (stop()) {
      cutShort = true;
      break;
    }
    const node = stack.pop()!;
    const R = remaining(problem, node.P, order, node.idx);
    const u = boundWith(prep, node.P, R, best.value);
    evaluated++;
    if (!beats(u)) continue;
    // branch on the first remaining candidate (in order) that still fits
    const next = R[0]; // `remaining` keeps the candidate order
    if (next === undefined) continue; // a leaf: P itself was scored when it was created
    const i = pos.get(next)!;
    const withP = applyAdd(problem, node.P, next);
    stack.push({ P: node.P, idx: i + 1, ub: u }); // exclude (explored after the include branch)
    if (withP !== null) {
      // UI review E1: the exact scoring (every tier set) is the costliest step of a node, so the deadline is checked again
      // before it. Cut short here, the include node stays open, unscored, under its parent's bound u (≥ withP's own value).
      if (stop()) {
        stack.push({ P: withP, idx: i + 1, ub: u });
        cutShort = true;
        break;
      }
      score(withP);
      stack.push({ P: withP, idx: i + 1, ub: u });
    }
  }
  if (cutShort) {
    // The open nodes still stand for their whole subtrees. Bound each one itself when time allows (a parent's bound is also
    // valid, only looser); an aborted run skips this so it returns at once.
    const refineUntil = clock() + REFINE_MS;
    for (const n of stack) {
      let u = n.ub;
      if (opts.signal?.aborted !== true && clock() < refineUntil) u = Math.min(u, boundWith(prep, n.P, remaining(problem, n.P, order, n.idx)));
      openMax = Math.max(openMax, u);
    }
  }
  const topList = [...top.values()].sort((a, b) => b.value - a.value).slice(0, TOP);
  if (best.value === -Infinity) return { best: incumbent, proven: false, bound: Infinity, evaluated, top: topList }; // nothing feasible found
  const proven = !cutShort;
  const bound = proven ? best.value : Math.max(best.value, openMax);
  return { best, proven, bound, evaluated, top: topList };
}

/** Candidates at or after `idx` in the order that may still join P (compatible and affordable). */
function remaining(problem: Problem, P: string[], order: string[], idx: number): string[] {
  const owned = new Set(P);
  const deepOwned = new Set<string>();
  for (const k of P) for (const d of problem.byKey[k]?.componentsDeep ?? []) deepOwned.add(d);
  const left = problem.req.souls - P.reduce((a, k) => a + (problem.byKey[k]?.cost ?? 0), 0);
  if (P.length >= problem.slots) return [];
  const out: string[] = [];
  for (let j = idx; j < order.length; j++) {
    const k = order[j]!;
    const c = problem.byKey[k]!;
    if (owned.has(k) || deepOwned.has(k) || c.cost > left || c.componentsDeep.some((d) => owned.has(d))) continue;
    out.push(k);
  }
  return out;
}

/** P plus `k`, or null when it breaks the slots or the souls (compatibility is checked by `remaining`). */
function applyAdd(problem: Problem, P: string[], k: string): string[] | null {
  if (P.length + 1 > problem.slots) return null;
  const cost = P.reduce((a, x) => a + problem.byKey[x]!.cost, 0) + problem.byKey[k]!.cost;
  if (cost > problem.req.souls) return null;
  return [...P, k];
}
