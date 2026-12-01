import { effectiveHp, measure } from '@dbm/engine';
import type { BuildInput, Dataset } from '@dbm/schema';
import { bestTiers, isSearchFeasible, toInput } from './feasible.ts';
import type { Problem, Scored } from './types.ts';

type Abilities = BuildInput['abilities'];

export interface Phase1Options {
  /** Time budget in milliseconds from the call. Unset means run to the fixpoint. */
  deadlineMs?: number;
  onProgress?(evaluated: number, best: Scored): void;
  /** Stop after the greedy construction (tests use this as the baseline). */
  greedyOnly?: boolean;
}

export interface Phase1Result {
  best: Scored;
  /** Up to 5 distinct item sets, best first, with exhaustive ability tiers. */
  top: Scored[];
  /** Measure evaluations performed (cache hits not counted). */
  evaluated: number;
}

interface Ev {
  v: number;
  /** Relative shortfall under `minEhp`; 0 when the floor is met or there is none. */
  sf: number;
}

const EPS = 1e-9;
const SWAP_IN = 30; // best-ranked outside items tried per swap
const PAIR_IN = 8; // best-ranked outside items combined into pairs
const FINAL_TOP = 8; // search-ranked builds given exhaustive tiers
const OUT_TOP = 5;

/**
 * Phase 1 (spec 4, 6.6.1): greedy construction, then first-improvement local search (add, drop, swap, upgrade/downgrade,
 * pair swap) with ability tiers held fixed during the search and refreshed greedily between rounds. The top builds found
 * get exhaustive tiers at the end. Deterministic: no randomness, ties break by candidate order.
 */
export function phase1(dataset: Dataset, problem: Problem, opts: Phase1Options = {}): Phase1Result {
  const t0 = performance.now();
  const timeUp = (): boolean => opts.deadlineMs !== undefined && performance.now() - t0 >= opts.deadlineMs;
  const { req, slots } = problem;
  const minEhp = req.minEhp;
  const lockedKeys = problem.locked.map((c) => c.key);
  const lockedSet = new Set(lockedKeys);
  const cands = problem.candidates;
  const spec = req.measure;

  let ab: Abilities = ['locked', 'locked', 'locked', 'locked'];
  let evaluated = 0;
  const cache = new Map<string, Ev>();
  const ehpCache = new Map<string, number>();
  const keyOf = (items: string[]): string => [...items].sort().join(',');

  // M39 is consulted only for the minEhp floor and green tie-breaks; the measure itself is the engine's `measure`.
  const ehpOf = (items: string[], abilities: Abilities = ab): number => {
    const k = keyOf(items) + '|' + abilities.join('');
    let e = ehpCache.get(k);
    if (e === undefined) {
      e = effectiveHp(dataset, toInput(problem, items, abilities), req.bulletShare).ehp;
      ehpCache.set(k, e);
    }
    return e;
  };

  /** Measure value (and EHP shortfall) of any item set under the current tiers, feasible or not. */
  const valOf = (items: string[]): Ev => {
    const k = keyOf(items) + '|' + ab.join('');
    let e = cache.get(k);
    if (e === undefined) {
      evaluated++;
      const v = measure(dataset, toInput(problem, items, ab), spec);
      const sf = minEhp === undefined ? 0 : Math.max(0, (minEhp - ehpOf(items)) / minEhp);
      e = { v, sf };
      cache.set(k, e);
    }
    return e;
  };

  /** Feasible sets only (null otherwise). */
  const evalSet = (items: string[]): Ev | null => (isSearchFeasible(problem, items) ? valOf(items) : null);
  const better = (a: Ev, b: Ev): boolean => (a.sf !== b.sf ? a.sf < b.sf : a.v > b.v + EPS * Math.max(1, Math.abs(b.v)));

  // every feasible set visited (with the tiers at the time) for the top-5 selection
  const visited = new Map<string, Scored>();
  const record = (items: string[], e: Ev): void => {
    if (e.sf > 0) return;
    const k = keyOf(items);
    const old = visited.get(k);
    if (!old || e.v > old.value) visited.set(k, { items: [...items], abilities: ab, value: e.v, ehp: 0 });
  };

  /** Remove `outs`, then add each of `ins` after dropping owned (non-locked) components of it. */
  const apply = (cur: string[], outs: string[], ins: string[]): string[] => {
    const drop = new Set(outs);
    for (const c of ins) for (const d of problem.byKey[c]!.componentsDeep) if (!lockedSet.has(d)) drop.add(d);
    const next = cur.filter((k) => !drop.has(k));
    for (const c of ins) if (!next.includes(c)) next.push(c);
    return next;
  };
  const owns = (items: string[], c: string): boolean => items.includes(c);
  /** True if some owned item already includes `c` as a component (adding `c` would be a downgrade, not a move). */
  const ownedUpgradeOf = (items: string[], c: string): boolean => items.some((k) => problem.byKey[k]!.componentsDeep.includes(c));

  // ---- greedy ----
  let cur: string[] = [...lockedKeys];
  let curEv: Ev = valOf(cur);
  ab = bestTiers(dataset, problem, cur, 'greedy').abilities;
  curEv = valOf(cur);

  const greedyFill = (): void => {
    const greensOwned = (): number => cur.filter((k) => problem.byKey[k]!.slot === 'vitality').length;
    // green quota first: value gain, EHP breaks ties; the remaining greens must still fit the slots and the souls
    while (greensOwned() < req.minGreen) {
      const need = req.minGreen - greensOwned();
      const greenCosts = cands.filter((c) => c.slot === 'vitality' && !owns(cur, c.key)).map((c) => c.cost).sort((a, b) => a - b);
      let pick: { items: string[]; gain: number; ehp: number } | null = null;
      for (const c of cands) {
        if (c.slot !== 'vitality' || owns(cur, c.key) || ownedUpgradeOf(cur, c.key)) continue;
        const next = apply(cur, [], [c.key]);
        if (!isSearchFeasible({ ...problem, req: { ...req, minGreen: 0 } }, next)) continue;
        const cost = next.reduce((a, k) => a + problem.byKey[k]!.cost, 0);
        const reserve = greenCosts.filter((x, i) => i !== greenCosts.indexOf(c.cost)).slice(0, need - 1).reduce((a, x) => a + x, 0);
        if (next.length + (need - 1) > slots || cost + reserve > req.souls) continue;
        const gain = valOf(next).v - curEv.v;
        const ehp = ehpOf(next);
        const tie = pick !== null && Math.abs(gain - pick.gain) <= EPS * Math.max(1, Math.abs(pick.gain));
        if (pick === null || (!tie && gain > pick.gain) || (tie && ehp > pick.ehp)) pick = { items: next, gain, ehp };
      }
      if (pick === null) break;
      cur = pick.items;
      curEv = valOf(cur);
    }
    // then value gain per soul
    for (;;) {
      let pick: { items: string[]; ev: Ev; score: number } | null = null;
      for (const c of cands) {
        if (owns(cur, c.key) || ownedUpgradeOf(cur, c.key)) continue;
        const next = apply(cur, [], [c.key]);
        if (next.length > slots) continue;
        const e = evalSet(next);
        if (e === null) continue;
        const added = next.reduce((a, k) => a + problem.byKey[k]!.cost, 0) - cur.reduce((a, k) => a + problem.byKey[k]!.cost, 0);
        const gain = curEv.sf > 0 ? curEv.sf - e.sf : e.v - curEv.v;
        if (!(gain > EPS) || (curEv.sf > 0 && e.sf >= curEv.sf)) continue;
        const score = gain / Math.max(1, added);
        if (pick === null || score > pick.score) pick = { items: next, ev: e, score };
      }
      if (pick === null) break;
      cur = pick.items;
      curEv = pick.ev;
    }
  };
  greedyFill();
  if (!isSearchFeasible(problem, cur)) {
    // quota fill failed under the reserve rule: fall back to the cheapest greens, then fill again
    const cheap = cands.filter((c) => c.slot === 'vitality').sort((a, b) => a.cost - b.cost);
    for (const c of cheap) {
      if (cur.filter((k) => problem.byKey[k]!.slot === 'vitality').length >= req.minGreen) break;
      const next = apply(cur, [], [c.key]);
      if (next.length <= slots) cur = next;
    }
    curEv = valOf(cur);
    greedyFill();
  }
  if (!isSearchFeasible(problem, cur)) throw new Error('phase 1 found no feasible build');
  record(cur, curEv);

  const refreshTiers = (): boolean => {
    const t = bestTiers(dataset, problem, cur, 'greedy');
    evaluated++;
    const same = t.abilities.join() === ab.join();
    if (same) return false;
    const before = valOf(cur);
    const prev = ab;
    ab = t.abilities;
    const after = valOf(cur);
    if (after.v > before.v + EPS * Math.max(1, Math.abs(before.v))) {
      curEv = after;
      return true;
    }
    ab = prev;
    return false;
  };
  refreshTiers();
  curEv = valOf(cur);
  record(cur, curEv);

  let bestSoFar = curEv;
  opts.onProgress?.(evaluated, { items: [...cur], abilities: ab, value: curEv.v, ehp: 0 });
  const accept = (items: string[], e: Ev): boolean => {
    if (!better(e, curEv)) return false;
    cur = items;
    curEv = e;
    record(cur, e);
    if (better(e, bestSoFar)) {
      bestSoFar = e;
      opts.onProgress?.(evaluated, { items: [...cur], abilities: ab, value: e.v, ehp: 0 });
    }
    return true;
  };
  const tryMove = (outs: string[], ins: string[]): boolean => {
    const next = apply(cur, outs, ins);
    if (keyOf(next) === keyOf(cur)) return false;
    const e = evalSet(next);
    if (e === null) return false;
    record(next, e);
    return accept(next, e);
  };

  // ---- local search ----
  /** Outside candidates ranked by their value if added to `cur` with the slot and budget limits relaxed. */
  const rankIn = (): string[] => {
    const scored: Array<{ k: string; v: number; sf: number }> = [];
    for (const c of cands) {
      if (owns(cur, c.key) || ownedUpgradeOf(cur, c.key)) continue;
      const e = valOf(apply(cur, [], [c.key]));
      scored.push({ k: c.key, v: e.v, sf: e.sf });
    }
    return scored.sort((a, b) => a.sf - b.sf || b.v - a.v).map((s) => s.k); // stable: candidate order breaks ties
  };

  const movable = (): string[] => cur.filter((k) => !lockedSet.has(k));

  const step = (): boolean => {
    // add (also upgrades: owned components are dropped), best-ranked first
    const ranked = rankIn();
    for (const c of ranked) {
      if (timeUp()) return false;
      if (tryMove([], [c])) return true;
    }
    // drop, then outs ordered by the least loss
    const outs = movable().map((k) => ({ k, e: valOf(cur.filter((x) => x !== k)) })).sort((a, b) => a.e.sf - b.e.sf || b.e.v - a.e.v).map((o) => o.k);
    for (const o of outs) if (tryMove([o], [])) return true;
    // single swap
    const top = ranked.slice(0, SWAP_IN);
    for (const o of outs) for (const c of top) {
      if (timeUp()) return false;
      if (tryMove([o], [c])) return true;
    }
    // downgrade: replace an owned item by one of its components
    for (const o of outs) for (const d of problem.byKey[o]!.componentsDeep) {
      if (problem.byKey[d] && !lockedSet.has(d) && tryMove([o], [d])) return true;
    }
    // pair moves: 2-for-2, 2-for-1, 1-for-2
    const pin = ranked.slice(0, PAIR_IN);
    const inPairs: string[][] = [];
    for (let i = 0; i < pin.length; i++) for (let j = i + 1; j < pin.length; j++) inPairs.push([pin[i]!, pin[j]!]);
    for (const o of outs) for (const ip of inPairs) {
      if (timeUp()) return false;
      if (tryMove([o], ip)) return true;
    }
    for (let a = 0; a < outs.length; a++) for (let b = a + 1; b < outs.length; b++) {
      if (timeUp()) return false;
      const op = [outs[a]!, outs[b]!];
      for (const c of pin) if (tryMove(op, [c])) return true;
      for (const ip of inPairs) if (tryMove(op, ip)) return true;
    }
    return false;
  };

  if (!opts.greedyOnly) {
    for (let round = 0; round < 8 && !timeUp(); round++) {
      while (!timeUp() && step()) { /* until no move improves */ }
      if (!refreshTiers()) break;
      record(cur, curEv);
    }
  }

  // ---- finish: exhaustive tiers for the top builds ----
  const ranked = [...visited.values()].sort((a, b) => b.value - a.value || keyOf(a.items).localeCompare(keyOf(b.items))).slice(0, opts.greedyOnly ? 1 : FINAL_TOP);
  const finals: Scored[] = [];
  for (const s of ranked) {
    const t = bestTiers(dataset, problem, s.items, opts.greedyOnly ? 'greedy' : 'exhaustive');
    evaluated += opts.greedyOnly ? 1 : problem.tierSets.length;
    const ehp = effectiveHp(dataset, toInput(problem, s.items, t.abilities), req.bulletShare).ehp;
    if (!isSearchFeasible(problem, s.items, ehp)) continue;
    finals.push({ items: s.items, abilities: t.abilities, value: t.value, ehp });
  }
  if (finals.length === 0) throw new Error('phase 1 found no feasible build');
  finals.sort((a, b) => b.value - a.value);
  const top = finals.slice(0, OUT_TOP);
  return { best: top[0]!, top, evaluated };
}
