/**
 * Review 2026-12-02 (best build scoring) section 3 finding 1: with every slot full, phase 1 ranked each outside candidate by a
 * set one item over the slots, which the engine truncates to the first 12, so every candidate scored the build's own value
 * and good swaps were never tried.
 */
import { describe, expect, it } from 'vitest';
import { measure } from '@dbm/engine';
import { applyMove, buildProblem, isSearchFeasible, phase1, rankCandidates, toInput } from '../src/index.ts';
import type { Ev, Problem, Scored } from '../src/index.ts';
import { loadDataset, req } from './helpers.ts';

const ds = loadDataset();
const FIGHT = { kind: 'fight', windowSeconds: 10 } as const;
// 52 000 souls (was 48 600): with Life Drain's T3 charges counted (M53) the greedy build buys charge items and, at 48 600, ran
// out of souls with one slot empty; the cases below need every slot full
const ghost = req({ heroKey: 'hero_ghost', souls: 52_000, measure: FIGHT, minGreen: 3 });

const problemOf = (r: ReturnType<typeof req>): Problem => {
  const p = buildProblem(ds, r);
  if ('status' in p) throw new Error(p.reason);
  return p;
};

/** Measure at fixed tiers (no EHP floor in these cases). */
const valueAt = (p: Problem, abilities: Scored['abilities']) => (items: string[]): number => measure(ds, toInput(p, items, abilities), p.req.measure);

describe('full build ranking (review finding 1)', () => {
  it('ranks swap candidates for a full build by sets within the slots, and they do not all tie with the build', () => {
    const p = problemOf(ghost);
    const g = phase1(ds, p, { greedyOnly: true });
    if ('status' in g) throw new Error(g.reason);
    const cur = g.best.items;
    expect(cur.length).toBe(p.slots);
    const at = valueAt(p, g.best.abilities);
    let largest = 0;
    const valOf = (items: string[]): Ev => {
      largest = Math.max(largest, items.length);
      return { v: at(items), sf: 0 };
    };
    const own = at(cur);
    const ranked = rankCandidates(p, cur, valOf);
    expect(ranked.length).toBeGreaterThan(30);
    const differ = ranked.filter((r) => Math.abs(r.v - own) > 1e-9 * Math.max(1, own)).length;
    expect(differ).toBeGreaterThan(ranked.length / 2);
    expect(largest).toBeLessThanOrEqual(p.slots);
    // every ranked candidate can enter by a legal single swap (slots, green minimum and souls)
    const locked = new Set(p.locked.map((l) => l.key));
    for (const r of ranked) {
      const legal = cur.some((o) => !locked.has(o) && isSearchFeasible(p, applyMove(p, cur, [o], [r.key])));
      expect(legal, r.key).toBe(true);
    }
  });

  it('never hands the engine more items than the slots', () => {
    const p = problemOf(ghost);
    const over = [...p.candidates.slice(0, p.slots + 1).map((c) => c.key)];
    expect(() => toInput(p, over, ['locked', 'locked', 'locked', 'locked'])).toThrow(/slots/);
  });

  // Phase 1 run to its fixpoint (no deadline), so the result does not depend on machine speed; it is the build the
  // optimiser hands phase 2 (which at 48,600 souls does not improve on it within the time limit).
  it('Lady Geist at 48,600 souls, fight 10 s, min green 3: phase 1 returns a build with no improving single swap', () => {
    const p = problemOf(ghost);
    const r = phase1(ds, p);
    if ('status' in r) throw new Error(r.reason);
    const best = r.best;
    const at = valueAt(p, best.abilities);
    const own = at(best.items);
    const locked = new Set(p.locked.map((l) => l.key));
    const improving: string[] = [];
    for (const o of best.items) {
      if (locked.has(o)) continue;
      for (const c of p.candidates) {
        if (best.items.includes(c.key) || best.items.some((k) => p.byKey[k]!.componentsDeep.includes(c.key))) continue;
        const next = applyMove(p, best.items, [o], [c.key]);
        if (!isSearchFeasible(p, next)) continue;
        // at the build's own tiers: a lower bound on the swapped build's best-tier value
        const v = at(next);
        if (v > own * (1 + 1e-9)) improving.push(`${o} -> ${c.key}: ${own.toFixed(0)} -> ${v.toFixed(0)}`);
      }
    }
    expect(improving).toEqual([]);
  }, 60_000);
});

describe('phase 1 seeds (review finding 1 follow-up)', () => {
  const cases = [
    req({ heroKey: 'hero_inferno', souls: 18_000, measure: FIGHT, minGreen: 0 }),
    req({ heroKey: 'hero_haze', souls: 18_000, measure: { kind: 'combo' }, minGreen: 2 }),
    req({ heroKey: 'hero_atlas', souls: 9000, measure: { kind: 'weapon' }, minGreen: 1, locks: ['upgrade_kinetic_sash'] }),
  ];
  it('is never below the single-seed search, keeps locks and the green minimum, and does not depend on the deadline', () => {
    for (const r of cases) {
      const p = problemOf(r);
      const one = phase1(ds, p, { singleSeed: true });
      const all = phase1(ds, p, { deadlineMs: 60_000 });
      const again = phase1(ds, p, { deadlineMs: 60_000 });
      const unbounded = phase1(ds, p, { deadlineMs: Infinity });
      if ('status' in one || 'status' in all || 'status' in again || 'status' in unbounded) throw new Error('infeasible');
      expect(all.best.value).toBeGreaterThanOrEqual(one.best.value - 1e-9);
      // the extra seeds stop at an evaluation budget, so a generous deadline and none give the same builds
      expect(again.best).toEqual(all.best);
      expect(unbounded.best).toEqual(all.best);
      expect(unbounded.top).toEqual(all.top);
      expect(unbounded.seeds).toEqual(all.seeds);
      expect(all.seeds.map((s) => s.seed)).toEqual(['mixed', 'spirit', 'weapon']);
      for (const s of all.top) {
        expect(isSearchFeasible(p, s.items, s.ehp)).toBe(true);
        expect(s.items.length).toBeLessThanOrEqual(p.slots);
      }
    }
  }, 120_000);

  // A real case where an extra seed matters: from the weapon-only greedy the search reaches a build the mixed seed's search
  // does not (the spirit-only seed never won on the review's benchmark cases; Seven and Infernus at
  // min green 3 are other weapon-seed wins).
  it('Haze at 48,600 souls, fight 10 s, min green 3: the weapon seed beats the mixed seed and its build is returned', () => {
    const p = problemOf(req({ heroKey: 'hero_haze', souls: 48_600, measure: FIGHT, minGreen: 3 }));
    const progress: number[] = [];
    const all = phase1(ds, p, { onProgress: (_n, b) => progress.push(b.value) });
    const one = phase1(ds, p, { singleSeed: true });
    if ('status' in all || 'status' in one) throw new Error('infeasible');
    const by = Object.fromEntries(all.seeds.map((s) => [s.seed, s.best]));
    expect(by.weapon!.value).toBeGreaterThan(by.mixed!.value * 1.01);
    for (const s of all.seeds) if (s.best) expect(isSearchFeasible(p, s.best.items)).toBe(true);
    // the returned build is at least every seed's own best (the finish only raises values with better tiers)
    for (const s of all.seeds) if (s.best) expect(all.best.value).toBeGreaterThanOrEqual(s.best.value - 1e-9);
    expect(all.best.value).toBeGreaterThan(one.best.value * 1.01);
    // progress never reports below a best already reported, though the later seeds start lower
    expect(progress.length).toBeGreaterThan(1);
    for (let i = 1; i < progress.length; i++) expect(progress[i]!).toBeGreaterThanOrEqual(progress[i - 1]!);
  }, 60_000);
});
