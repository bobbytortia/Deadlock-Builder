import { effectiveHp, measure } from '@dbm/engine';
import type { BuildInput, Dataset } from '@dbm/schema';
import { bestTiers, isSearchFeasible, toInput } from './feasible.ts';
import type { Candidate, Infeasible, Problem, Scored } from './types.ts';

type Abilities = BuildInput['abilities'];

export interface Phase1Options {
  /** Time budget in milliseconds from the call. Unset means run to the fixpoint. */
  deadlineMs?: number;
  onProgress?(evaluated: number, best: Scored): void;
  /** Stop after the greedy construction (tests use this as the baseline). */
  greedyOnly?: boolean;
  /** Search from the mixed greedy seed only (tests compare against it). */
  singleSeed?: boolean;
}

export type SeedName = 'mixed' | 'spirit' | 'weapon';

/** One seed's own search: its best build at search tiers (null when its greedy start found no feasible build). */
export interface SeedRun {
  seed: SeedName;
  best: Scored | null;
  /** Measure evaluations this seed's construction and search performed (cache hits not counted). */
  evaluated: number;
}

export interface Phase1Result {
  best: Scored;
  /** Up to 5 distinct item sets, best first, with exhaustive ability tiers. */
  top: Scored[];
  /** Measure evaluations performed (cache hits not counted). */
  evaluated: number;
  /** Each seed that ran, in order (the mixed seed first). Empty with `greedyOnly`. */
  seeds: SeedRun[];
}

export interface Ev {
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
 * Evaluation budget of each extra seed (spirit, weapon): at most what the mixed seed used (construction and search), and at
 * most this many. On the review's benchmark (six heroes at 48,600 souls, fight 10 s, min green 0 and 3) the mixed seed used
 * 3,300 to 6,100 evaluations and the extra seeds 600 to 3,900 to reach their fixpoints, so neither limit cut a benchmark
 * seed short; the cap only bounds a pathological seed (about 0.6 s of search on this data).
 */
const SEED_EVAL_CAP = 6000;

/** Remove `outs` from `cur`, then add each of `ins` after dropping owned (non-locked) components of it. */
export function applyMove(problem: Problem, cur: string[], outs: string[], ins: string[]): string[] {
  const locked = problem.locked;
  const drop = new Set(outs);
  for (const c of ins) for (const d of problem.byKey[c]!.componentsDeep) if (!locked.some((l) => l.key === d)) drop.add(d);
  const next = cur.filter((k) => !drop.has(k));
  for (const c of ins) if (!next.includes(c)) next.push(c);
  return next;
}

/** True if some owned item already includes `c` as a component (adding `c` would be a downgrade, not a move). */
const ownsUpgradeOf = (problem: Problem, items: string[], c: string): boolean => items.some((k) => problem.byKey[k]!.componentsDeep.includes(c));

export interface RankedCandidate {
  key: string;
  /** The value the candidate was ranked by. */
  v: number;
  /** Relative EHP shortfall of the ranked set (see `Ev`). */
  sf: number;
}

/**
 * Outside candidates ranked for the next move into `cur`, best first.
 *
 * - A candidate that fits the slots (a free slot, or an upgrade that drops an owned component) is ranked by `cur + c`, with
 *   the budget relaxed (unchanged behaviour: a later swap may free the souls).
 * - With every slot full, `cur + c` is one item over the slots. The engine keeps only the first 12 items, so that set would
 *   score `cur` itself and every candidate would tie (review 2026-12-02, section 3, finding 1). Such a candidate is ranked by
 *   `cur − w + c` instead, where `w` is the weakest movable item: the first in the order of least loss on removal (EHP
 *   shortfall first, then value) that keeps the greens the minimum needs.
 * - A full-build candidate that no single removal brings within the souls is skipped: it cannot enter by a single swap, and
 *   ranking it would push legal swaps out of the top. When `cur − w + c` itself is over the souls but another removal is
 *   not, the candidate is still ranked by `cur − w + c` (the swap move then tries every owned item). Ranking by the first
 *   affordable removal instead was measured on the review's 12 benchmark cases: 3 came out lower (up to 3.4%) and 1 higher,
 *   because it ranks dear candidates against dear removals rather than by what they add.
 *
 * The removal order is found once per call (one evaluation per owned item, the same sets the drop move scores) and the budget
 * check is arithmetic, so ranking stays one evaluation per candidate. It is a cheap proxy for "the best swap of `c` for some
 * owned item": the swap move itself then tries every owned item against the top candidates.
 *
 * No set over the slots is ever evaluated.
 */
export function rankCandidates(problem: Problem, cur: string[], valOf: (items: string[]) => Ev, timeUp: () => boolean = () => false): RankedCandidate[] {
  const locked = new Set(problem.locked.map((l) => l.key));
  const isGreen = (k: string): boolean => problem.byKey[k]!.slot === 'vitality';
  let removals: string[] | null = null;
  const removalOrder = (): string[] =>
    (removals ??= cur
      .filter((k) => !locked.has(k))
      .map((k) => ({ k, e: valOf(cur.filter((x) => x !== k)) }))
      .sort((a, b) => a.e.sf - b.e.sf || b.e.v - a.e.v) // stable: owned order breaks ties
      .map((o) => o.k));
  const scored: RankedCandidate[] = [];
  for (const c of problem.candidates) {
    if (timeUp()) break;
    if (cur.includes(c.key) || ownsUpgradeOf(problem, cur, c.key)) continue;
    let next = applyMove(problem, cur, [], [c.key]);
    if (next.length > problem.slots) {
      const greens = next.filter(isGreen).length;
      const cost = next.reduce((a, k) => a + problem.byKey[k]!.cost, 0);
      const greenOk = (o: string): boolean => !isGreen(o) || greens - 1 >= problem.req.minGreen;
      // no single swap brings `c` in within the slots, the green minimum and the souls: not ranked
      if (!removalOrder().some((o) => greenOk(o) && cost - problem.byKey[o]!.cost <= problem.req.souls)) continue;
      const w = removalOrder().find(greenOk)!;
      next = next.filter((k) => k !== w);
    }
    const e = valOf(next);
    scored.push({ key: c.key, v: e.v, sf: e.sf });
  }
  return scored.sort((a, b) => a.sf - b.sf || b.v - a.v); // stable: candidate order breaks ties
}

/**
 * Phase 1 (spec 4, 6.6.1): greedy construction, then first-improvement local search (add, drop, swap, upgrade/downgrade,
 * pair swap) with ability tiers held fixed during the search and refreshed greedily between rounds. The top builds found
 * get exhaustive tiers at the end (best set that still meets `minEhp`). Deterministic when no deadline is set: no randomness,
 * ties break by candidate order. Returns `{ status: 'infeasible' }` when no feasible build is found.
 *
 * Three seeds (review 2026-12-02, section 3, follow-up to finding 1): single swaps rarely cross from a gun build to a spirit
 * build, so after the search from the mixed greedy (every candidate), the same search runs again from a greedy over spirit
 * items only and one over weapon items only (each with the green minimum filled first). The mixed seed runs first, exactly
 * as a single-seed search would, and its top builds get their exhaustive tiers before the other seeds start, so the result
 * is never below the single-seed one. Each extra seed stops at an evaluation budget (`SEED_EVAL_CAP`), not a share of the
 * time, so the result does not depend on machine speed unless the deadline (a hard stop) is reached. `greedyOnly` uses the
 * mixed seed alone.
 */
export function phase1(dataset: Dataset, problem: Problem, opts: Phase1Options = {}): Phase1Result | Infeasible {
  const t0 = performance.now();
  // The wall-clock deadline is a hard stop. An extra seed also stops at its evaluation budget (`evalStop`), which keeps the
  // result independent of machine speed whenever the deadline is not reached.
  let evalStop = Infinity;
  const timeUp = (): boolean => evaluated >= evalStop || (opts.deadlineMs !== undefined && performance.now() - t0 >= opts.deadlineMs);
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

  // The highest EHP of any build the search visited that meets every other setting: named when the floor is never met.
  let topEhp = -Infinity;
  /** Feasible sets only (null otherwise). */
  const evalSet = (items: string[]): Ev | null => {
    if (!isSearchFeasible(problem, items)) return null;
    const e = valOf(items);
    if (minEhp !== undefined) topEhp = Math.max(topEhp, ehpOf(items));
    return e;
  };
  /** Player wording for "no build found": what the search tried, and the setting it could not meet when that is known. */
  const noBuild = (): Infeasible => {
    const greens = cur.filter((k) => problem.byKey[k]!.slot === 'vitality').length;
    let reason = 'The search found no build meeting these settings.';
    if (greens < req.minGreen) reason = `The search found no build holding ${req.minGreen} green items within the souls and slots.`;
    else if (minEhp !== undefined) {
      reason = `The search found no build meeting the minimum EHP of ${minEhp}`;
      reason += Number.isFinite(topEhp) ? `; the highest it reached was ${Math.floor(topEhp)}.` : '.';
    }
    return { status: 'infeasible', reason };
  };
  const better = (a: Ev, b: Ev): boolean => (a.sf !== b.sf ? a.sf < b.sf : a.v > b.v + EPS * Math.max(1, Math.abs(b.v)));

  // Every feasible set visited, for the top-5 selection. `value` and `abilities` are the search-tier ones (fixed or greedy
  // tiers at the time), not exhaustive; they only rank builds and serve as the fallback tiers at the end.
  const visited = new Map<string, Scored>();
  let seedBest: Scored | null = null; // the current seed's best feasible build (search tiers)
  const record = (items: string[], e: Ev): void => {
    if (e.sf > 0) return;
    if (seedBest === null || e.v > seedBest.value) seedBest = { items: [...items], abilities: ab, value: e.v, ehp: 0 };
    const k = keyOf(items);
    const old = visited.get(k);
    if (!old || e.v > old.value) visited.set(k, { items: [...items], abilities: ab, value: e.v, ehp: 0 });
  };

  const apply = (cur: string[], outs: string[], ins: string[]): string[] => applyMove(problem, cur, outs, ins);
  const owns = (items: string[], c: string): boolean => items.includes(c);
  const ownedUpgradeOf = (items: string[], c: string): boolean => ownsUpgradeOf(problem, items, c);

  // ---- greedy ----
  let cur: string[] = [...lockedKeys];
  let curEv: Ev = valOf(cur);

  /** Green quota from every green, then the value-per-soul fill from `pool`. */
  const greedyFill = (pool: Candidate[]): void => {
    const greensOwned = (): number => cur.filter((k) => problem.byKey[k]!.slot === 'vitality').length;
    // green quota first: value gain, EHP breaks ties; the remaining greens must still fit the slots and the souls
    while (greensOwned() < req.minGreen) {
      const need = req.minGreen - greensOwned();
      const greenCosts = cands.filter((c) => c.slot === 'vitality' && !owns(cur, c.key)).map((c) => c.cost).sort((a, b) => a - b);
      let pick: { items: string[]; gain: number; ehp: number } | null = null;
      // the quota fill ignores the deadline: it is cheap, and a time limit must never make a feasible problem infeasible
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
      for (const c of pool) {
        if (timeUp()) break;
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
      if (timeUp()) break;
    }
  };
  /** Greedy start from the locks over `pool` (tiers reset first). False when it found no feasible build. */
  const construct = (pool: Candidate[]): boolean => {
    seedBest = null;
    cur = [...lockedKeys];
    ab = ['locked', 'locked', 'locked', 'locked'];
    curEv = valOf(cur);
    if (!timeUp()) ab = bestTiers(dataset, problem, cur, 'greedy').abilities;
    curEv = valOf(cur);
    greedyFill(pool);
    if (!isSearchFeasible(problem, cur)) {
      // quota fill failed under the reserve rule: fall back to the cheapest greens, then fill again
      const cheap = cands.filter((c) => c.slot === 'vitality').sort((a, b) => a.cost - b.cost);
      for (const c of cheap) {
        if (cur.filter((k) => problem.byKey[k]!.slot === 'vitality').length >= req.minGreen) break;
        const next = apply(cur, [], [c.key]);
        if (next.length <= slots) cur = next;
      }
      curEv = valOf(cur);
      greedyFill(pool);
    }
    if (!isSearchFeasible(problem, cur)) return false;
    record(cur, curEv);
    return true;
  };
  if (!construct(cands)) return noBuild();

  const refreshTiers = (): boolean => {
    if (curEv.sf > 0) {
      // the effective-health floor is unmet under these tiers: look for the tier set that meets it (or comes closest)
      const prevAb = ab;
      let bestSet = ab;
      let bestEv = curEv;
      for (const set of problem.tierSets) {
        if (timeUp()) break;
        ab = set;
        const e = valOf(cur);
        if (better(e, bestEv)) {
          bestEv = e;
          bestSet = set;
        }
      }
      ab = bestSet;
      curEv = valOf(cur);
      return bestSet !== prevAb;
    }
    if (timeUp()) return false;
    const t = bestTiers(dataset, problem, cur, 'greedy');
    evaluated++;
    const same = t.abilities.join() === ab.join();
    if (same) return false;
    const before = valOf(cur);
    const prev = ab;
    ab = t.abilities;
    const after = valOf(cur);
    // a tier change must not break the effective-health floor
    if (after.sf <= before.sf && (after.sf < before.sf || after.v > before.v + EPS * Math.max(1, Math.abs(before.v)))) {
      curEv = after;
      return true;
    }
    ab = prev;
    return false;
  };
  if (!timeUp()) refreshTiers();
  curEv = valOf(cur);
  record(cur, curEv);

  // Progress is monotone: a report never shows a value below one already reported for a build meeting the EHP floor, so a
  // later seed's search (which starts lower) reports only once it passes the best so far.
  let bestSoFar = curEv;
  let reportedTop = -Infinity;
  const report = (e: Ev): void => {
    if (e.sf === 0) {
      if (e.v < reportedTop) return;
      reportedTop = e.v;
    } else if (Number.isFinite(reportedTop)) return;
    opts.onProgress?.(evaluated, { items: [...cur], abilities: ab, value: e.v, ehp: 0 });
  };
  report(curEv);
  const accept = (items: string[], e: Ev): boolean => {
    if (!better(e, curEv)) return false;
    cur = items;
    curEv = e;
    record(cur, e);
    if (better(e, bestSoFar)) {
      bestSoFar = e;
      report(e);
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
  const rankIn = (): string[] => rankCandidates(problem, cur, valOf, timeUp).map((s) => s.key);

  const movable = (): string[] => cur.filter((k) => !lockedSet.has(k));

  const step = (): boolean => {
    // add (also upgrades: owned components are dropped), best-ranked first
    const ranked = rankIn();
    if (timeUp()) return false;
    for (const c of ranked) {
      if (timeUp()) return false;
      if (tryMove([], [c])) return true;
    }
    // drop, then outs ordered by the least loss
    const outs = movable().filter(() => !timeUp()).map((k) => ({ k, e: valOf(cur.filter((x) => x !== k)) })).sort((a, b) => a.e.sf - b.e.sf || b.e.v - a.e.v).map((o) => o.k);
    for (const o of outs) {
      if (timeUp()) return false;
      if (tryMove([o], [])) return true;
    }
    // single swap
    const top = ranked.slice(0, SWAP_IN);
    for (const o of outs) for (const c of top) {
      if (timeUp()) return false;
      if (tryMove([o], [c])) return true;
    }
    // downgrade: replace an owned item by one of its components
    for (const o of outs) for (const d of problem.byKey[o]!.componentsDeep) {
      if (timeUp()) return false;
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

  const localSearch = (): void => {
    for (let round = 0; round < 8 && !timeUp(); round++) {
      while (!timeUp() && step()) { /* until no move improves */ }
      if (timeUp() || !refreshTiers()) break;
      record(cur, curEv);
    }
  };

  // ---- finish: exhaustive tiers for the top builds (search tiers once the deadline has passed) ----
  /** The `n` best visited builds by search value, leaving out the keys in `skip`. */
  const topVisited = (n: number, skip: ReadonlySet<string>): Scored[] =>
    [...visited.values()].filter((s) => !skip.has(keyOf(s.items))).sort((a, b) => b.value - a.value || keyOf(a.items).localeCompare(keyOf(b.items))).slice(0, n);
  const finish = (ranked: Scored[], finals: Scored[]): void => {
    for (const s of ranked) {
      let abilities = s.abilities;
      let value = s.value;
      let ehp = effectiveHp(dataset, toInput(problem, s.items, abilities), req.bulletShare).ehp;
      if (!opts.greedyOnly && !timeUp()) {
        // exhaustive tiers: the highest-value set whose build still meets minEhp; the search tiers if none does
        if (minEhp === undefined) {
          const t = bestTiers(dataset, problem, s.items, 'exhaustive');
          evaluated += problem.tierSets.length;
          if (t.value >= value) {
            abilities = t.abilities;
            value = t.value;
            ehp = effectiveHp(dataset, toInput(problem, s.items, abilities), req.bulletShare).ehp;
          }
        } else {
          for (const set of problem.tierSets) {
            if (timeUp()) break;
            evaluated++;
            const v = measure(dataset, toInput(problem, s.items, set), spec);
            if (v <= value) continue;
            const h = effectiveHp(dataset, toInput(problem, s.items, set), req.bulletShare).ehp;
            if (h >= minEhp) {
              abilities = set;
              value = v;
              ehp = h;
            }
          }
        }
      } else if (opts.greedyOnly) {
        const t = bestTiers(dataset, problem, s.items, 'greedy');
        evaluated++;
        const h = effectiveHp(dataset, toInput(problem, s.items, t.abilities), req.bulletShare).ehp;
        if (t.value >= value && isSearchFeasible(problem, s.items, h)) {
          abilities = t.abilities;
          value = t.value;
          ehp = h;
        }
      }
      if (minEhp !== undefined && isSearchFeasible(problem, s.items)) topEhp = Math.max(topEhp, ehp);
      if (!isSearchFeasible(problem, s.items, ehp)) continue;
      finals.push({ items: s.items, abilities, value, ehp });
    }
  };

  const finals: Scored[] = [];
  const seedRuns: SeedRun[] = [];
  if (opts.greedyOnly) finish(topVisited(1, new Set()), finals);
  else {
    localSearch();
    const mixedEvals = evaluated;
    seedRuns.push({ seed: 'mixed', best: seedBest, evaluated: mixedEvals });
    const first = topVisited(FINAL_TOP, new Set());
    finish(first, finals);

    // ---- more seeds: spirit items, then weapon items (each with the green minimum), each on an evaluation budget ----
    const seeds: Array<[SeedName, Candidate[]]> = opts.singleSeed ? [] : [['spirit', cands.filter((c) => c.slot === 'spirit')], ['weapon', cands.filter((c) => c.slot === 'weapon')]];
    const budget = Math.min(mixedEvals, SEED_EVAL_CAP);
    let ran = false;
    for (const [name, pool] of seeds) {
      if (timeUp()) break;
      const start = evaluated;
      evalStop = start + budget;
      const ok = construct(pool);
      if (ok) {
        ran = true;
        if (!timeUp()) refreshTiers();
        curEv = valOf(cur);
        record(cur, curEv);
        localSearch();
      }
      seedRuns.push({ seed: name, best: ok ? seedBest : null, evaluated: evaluated - start });
      evalStop = Infinity;
    }
    if (ran) finish(topVisited(FINAL_TOP, new Set(first.map((s) => keyOf(s.items)))), finals);
  }
  if (finals.length === 0) return noBuild();
  finals.sort((a, b) => b.value - a.value);
  const top = finals.slice(0, OUT_TOP);
  return { best: top[0]!, top, evaluated, seeds: seedRuns };
}
