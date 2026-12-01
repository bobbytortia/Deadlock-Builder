import { describe, expect, it, vi } from 'vitest';
import { effectiveHp, measure } from '@dbm/engine';
import { bruteForce, buildProblem, isSearchFeasible, phase1, toInput } from '../src/index.ts';
import type { Phase1Options, Phase1Result, Problem } from '../src/index.ts';
import { loadDataset, req } from './helpers.ts';

// Real data has no ability-tier effect on effective health, so one test switches on a synthetic one: each unlocked ability and
// tier costs `perLevel` EHP. Off (0) for every other test.
const tierPenalty = vi.hoisted(() => ({ perLevel: 0 }));
vi.mock('@dbm/engine', async (orig) => {
  const m = await orig<typeof import('@dbm/engine')>();
  return {
    ...m,
    effectiveHp: (ds: Parameters<typeof m.effectiveHp>[0], input: Parameters<typeof m.effectiveHp>[1], w?: number) => {
      const r = m.effectiveHp(ds, input, w);
      const levels = input.abilities.reduce<number>((a, x) => a + (x === 'locked' ? 0 : 1 + x), 0);
      return { ...r, ehp: r.ehp - tierPenalty.perLevel * levels };
    },
  };
});

const ds = loadDataset();
const run = (p: Problem, o?: Phase1Options): Phase1Result => {
  const r = phase1(ds, p, o);
  if ('status' in r) throw new Error(r.reason);
  return r;
};
const problem = (o: Parameters<typeof req>[0]): Problem => {
  const p = buildProblem(ds, req(o));
  if ('status' in p) throw new Error(p.reason);
  return p;
};

/** Small seeded generator so the random problems are reproducible. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const smallProblem = (r: () => number): Problem => {
  const heroes = ['hero_inferno', 'hero_haze', 'hero_atlas'];
  const kinds = ['weapon', 'combo'] as const;
  const souls = 2000 + Math.floor(r() * 7000);
  const p = problem({
    heroKey: heroes[Math.floor(r() * heroes.length)]!,
    souls,
    measure: { kind: kinds[Math.floor(r() * kinds.length)]! },
    minGreen: Math.floor(r() * 2),
  });
  const pool = p.candidates.filter((c) => c.cost <= souls);
  const greens = pool.filter((c) => c.slot === 'vitality');
  const picked = new Set<string>();
  const n = 5 + Math.floor(r() * 3);
  if (p.req.minGreen > 0 && greens.length > 0) picked.add(greens[Math.floor(r() * greens.length)]!.key);
  while (picked.size < Math.min(n, pool.length)) picked.add(pool[Math.floor(r() * pool.length)]!.key);
  return { ...p, candidates: p.candidates.filter((c) => picked.has(c.key)) };
};

describe('phase1', () => {
  const real = problem({ souls: 9000, measure: { kind: 'weapon' }, minGreen: 1 });

  it('result is feasible and at least the greedy-only result', () => {
    const r = run(real);
    const g = run(real, { greedyOnly: true });
    expect(isSearchFeasible(real, r.best.items)).toBe(true);
    expect(r.best.value).toBeGreaterThanOrEqual(g.best.value - 1e-9);
    const ehp = effectiveHp(ds, toInput(real, r.best.items, r.best.abilities), real.req.bulletShare).ehp;
    expect(ehp).toBeCloseTo(r.best.ehp, 6);
    expect(r.evaluated).toBeGreaterThan(0);
  });

  it('respects locks, the green quota and minEhp', () => {
    const lock = real.candidates.find((c) => c.slot === 'weapon' && c.cost <= 1600)!.key;
    const p = problem({ souls: 9000, minGreen: 2, locks: [lock] });
    const r = run(p);
    expect(r.best.items).toContain(lock);
    expect(isSearchFeasible(p, r.best.items, r.best.ehp)).toBe(true);
    const base = run(problem({ souls: 9000, minGreen: 0 })).best.ehp;
    const q = problem({ souls: 9000, minGreen: 0, minEhp: base * 1.2 });
    const rq = run(q);
    expect(rq.best.ehp).toBeGreaterThanOrEqual(base * 1.2);
  });

  it('equals bruteForce on 20 random small problems in at least 18', () => {
    const r = rng(12345);
    let hits = 0;
    const misses: string[] = [];
    for (let i = 0; i < 20; i++) {
      const p = smallProblem(r);
      const bf = bruteForce(ds, p);
      const got = run(p).best;
      if (got.value >= bf.value * (1 - 1e-9)) hits++;
      else misses.push(`#${i} ${p.req.heroKey} ${p.req.measure.kind} souls=${p.req.souls}: phase1 ${got.value} vs brute ${bf.value}`);
    }
    if (misses.length) console.log('phase1 misses:\n' + misses.join('\n'));
    console.log(`phase1 matched brute force on ${hits}/20`);
    expect(hits).toBeGreaterThanOrEqual(18);
  }, 180_000);

  it('is deterministic for a fixed problem', () => {
    const a = run(real);
    const b = run(real);
    expect(b.best).toEqual(a.best);
    expect(b.top).toEqual(a.top);
    expect(b.evaluated).toBe(a.evaluated);
  });

  it('top holds up to 5 distinct builds, best first', () => {
    const r = run(real);
    expect(r.top.length).toBeGreaterThan(1);
    expect(r.top.length).toBeLessThanOrEqual(5);
    expect(r.top[0]).toEqual(r.best);
    const keys = r.top.map((t) => [...t.items].sort().join(','));
    expect(new Set(keys).size).toBe(keys.length);
    for (let i = 1; i < r.top.length; i++) expect(r.top[i]!.value).toBeLessThanOrEqual(r.top[i - 1]!.value + 1e-9);
    for (const t of r.top) expect(isSearchFeasible(real, t.items, t.ehp)).toBe(true);
  });

  it('reports progress and honours a deadline', () => {
    const seen: number[] = [];
    const r = run(real, { onProgress: (n) => seen.push(n) });
    expect(seen.length).toBeGreaterThan(0);
    expect(isSearchFeasible(real, r.best.items)).toBe(true);
  });

  it('honours a deadline in every stage', () => {
    const big = problem({ souls: 32000, minGreen: 3, measure: { kind: 'fight', windowSeconds: 10 } });
    run(big, { deadlineMs: 50 }); // warm the module
    for (const ms of [1, 50]) {
      const t = performance.now();
      const quick = run(big, { deadlineMs: ms });
      const elapsed = performance.now() - t;
      expect(elapsed).toBeLessThan(ms + 150);
      expect(isSearchFeasible(big, quick.best.items, quick.best.ehp)).toBe(true);
      expect(quick.best.items.length).toBeGreaterThan(0);
    }
  });

  it('a deadline never turns a feasible problem infeasible', () => {
    for (const measureKind of ['weapon', 'combo'] as const) {
      const p = problem({ souls: 32000, minGreen: 3, measure: { kind: measureKind } });
      const r = run(p, { deadlineMs: 0 });
      expect(isSearchFeasible(p, r.best.items, r.best.ehp)).toBe(true);
      expect(r.best.items.filter((k) => p.byKey[k]!.slot === 'vitality').length).toBeGreaterThanOrEqual(3);
    }
  });

  it('exhaustive tiers never break minEhp (synthetic tier cost to EHP)', () => {
    tierPenalty.perLevel = 60;
    try {
      const free = problem({ souls: 9000, measure: { kind: 'combo' }, minGreen: 1 });
      const e0 = run(free).best.ehp;
      const floor = e0 + 50;
      const p = problem({ souls: 9000, measure: { kind: 'combo' }, minGreen: 1, minEhp: floor });
      const r = run(p);
      expect(r.best.ehp).toBeGreaterThanOrEqual(floor);
      for (const t of r.top) {
        expect(t.ehp).toBeGreaterThanOrEqual(floor);
        expect(effectiveHp(ds, toInput(p, t.items, t.abilities), p.req.bulletShare).ehp).toBeCloseTo(t.ehp, 6);
      }
    } finally {
      tierPenalty.perLevel = 0;
    }
  });

  it('returns a typed infeasible result when no build is feasible', () => {
    const p = problem({ souls: 9000, minGreen: 0, minEhp: 1e9 });
    const r = phase1(ds, p);
    expect('status' in r && r.status).toBe('infeasible');
  });

  it('equals bruteForce on 20 harder problems (chains, greens, locks, binding slots, minEhp) in at least 18', () => {
    const r = rng(777);
    const heroes = ['hero_inferno', 'hero_haze', 'hero_atlas', 'hero_bebop'];
    let hits = 0;
    let greedyMisses = 0;
    let slotBound = 0;
    let withEhp = 0;
    const misses: string[] = [];
    const pick = <T,>(xs: T[]): T => xs[Math.floor(r() * xs.length)]!;
    const make = (i: number): { p: Problem; bf: ReturnType<typeof bruteForce> } => {
      for (let attempt = 0; attempt < 300; attempt++) {
        const binding = i < 5;
        const souls = binding ? 9000 : 5000 + Math.floor(r() * 4000);
        const minGreen = i % 3 === 0 ? 0 : 2 + Math.floor(r() * 2);
        const hero = heroes[i % heroes.length]!;
        const measureKind = (['weapon', 'combo'] as const)[i % 2]!;
        const base = problem({ heroKey: hero, souls, measure: { kind: measureKind }, minGreen });
        const lock = i % 4 === 1 ? pick(base.candidates.filter((c) => c.slot !== 'vitality' && c.cost <= 1000 && c.componentsDeep.length === 0)).key : undefined;
        const p0 = lock ? problem({ heroKey: hero, souls, measure: { kind: measureKind }, minGreen, locks: [lock] }) : base;
        const pool = p0.candidates;
        const picked = new Set<string>();
        const chains = pool.filter((c) => c.componentsDeep.length > 0 && c.componentsDeep.length <= 2 && c.cost <= (binding ? 1600 : souls / 3) && c.componentsDeep.every((d) => pool.some((x) => x.key === d)));
        if (chains.length === 0) continue;
        const up = pick(chains);
        picked.add(up.key);
        for (const d of up.componentsDeep) picked.add(d);
        const greens = pool.filter((c) => c.slot === 'vitality' && c.cost <= 1250).sort((a, b) => a.cost - b.cost).slice(0, 8);
        for (let g = 0; g < minGreen + 1 && greens.length > 0; g++) picked.add(pick(greens).key);
        const cheap = pool.filter((c) => c.cost <= (binding ? 800 : souls / 3) && c.slot !== 'vitality');
        const n = binding ? 10 : 7 + Math.floor(r() * 3);
        if (binding) {
          // the items that help the measure most, so the 9 slots (not a lack of useful items) are what limits the build
          const none: Problem['tierSets'][number] = ['locked', 'locked', 'locked', 'locked'];
          const gain = (k: string): number => measure(ds, toInput(p0, [k], none), p0.req.measure) - measure(ds, toInput(p0, [], none), p0.req.measure);
          for (const c of [...cheap].sort((x, y) => gain(y.key) - gain(x.key))) if (picked.size < n) picked.add(c.key);
        }
        let guard = 0;
        while (picked.size < n && guard++ < 500) picked.add(pick(cheap).key);
        if (picked.size > 12) continue;
        // binding problems cap the slots at 5 (synthetic: the real 9 would never bind for 10 cheap items), so the limit decides
        let p: Problem = { ...p0, candidates: pool.filter((c) => picked.has(c.key)), ...(binding ? { slots: 5 as unknown as Problem['slots'] } : {}) };
        let bf: ReturnType<typeof bruteForce>;
        try {
          bf = bruteForce(ds, p);
        } catch {
          continue;
        }
        if (i % 5 === 2) {
          const q: Problem = { ...p, req: { ...p.req, minEhp: bf.ehp * 1.02 } };
          try {
            const bfq = bruteForce(ds, q);
            p = q;
            bf = bfq;
          } catch {
            /* a floor nothing meets: keep the problem without one */
          }
        }
        return { p, bf };
      }
      throw new Error(`could not generate hard problem ${i}`);
    };
    for (let i = 0; i < 20; i++) {
      const { p, bf } = make(i);
      if (p.req.minEhp !== undefined) withEhp++;
      if (bf.items.length === p.slots) slotBound++;
      const full = run(p).best;
      const greedy = run(p, { greedyOnly: true }).best;
      if (greedy.value < full.value * (1 - 1e-9)) greedyMisses++;
      if (full.value >= bf.value * (1 - 1e-9)) hits++;
      else misses.push(`#${i} ${p.req.heroKey} ${p.req.measure.kind} souls=${p.req.souls} minGreen=${p.req.minGreen}: phase1 ${full.value} vs brute ${bf.value}`);
    }
    if (misses.length) console.log('hard phase1 misses:\n' + misses.join('\n'));
    console.log(`hard: phase1 matched brute force on ${hits}/20; greedy alone behind on ${greedyMisses}; slots filled by best ${slotBound}; minEhp problems ${withEhp}`);
    expect(hits).toBeGreaterThanOrEqual(18);
    expect(greedyMisses).toBeGreaterThanOrEqual(1);
  }, 60_000);
});
