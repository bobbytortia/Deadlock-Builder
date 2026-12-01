import { describe, expect, it } from 'vitest';
import { effectiveHp } from '@dbm/engine';
import { bruteForce, buildProblem, isSearchFeasible, phase1, toInput } from '../src/index.ts';
import type { Problem } from '../src/index.ts';
import { loadDataset, req } from './helpers.ts';

const ds = loadDataset();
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
    const r = phase1(ds, real);
    const g = phase1(ds, real, { greedyOnly: true });
    expect(isSearchFeasible(real, r.best.items)).toBe(true);
    expect(r.best.value).toBeGreaterThanOrEqual(g.best.value - 1e-9);
    const ehp = effectiveHp(ds, toInput(real, r.best.items, r.best.abilities), real.req.bulletShare).ehp;
    expect(ehp).toBeCloseTo(r.best.ehp, 6);
    expect(r.evaluated).toBeGreaterThan(0);
  });

  it('respects locks, the green quota and minEhp', () => {
    const lock = real.candidates.find((c) => c.slot === 'weapon' && c.cost <= 1600)!.key;
    const p = problem({ souls: 9000, minGreen: 2, locks: [lock] });
    const r = phase1(ds, p);
    expect(r.best.items).toContain(lock);
    expect(isSearchFeasible(p, r.best.items, r.best.ehp)).toBe(true);
    const base = phase1(ds, problem({ souls: 9000, minGreen: 0 })).best.ehp;
    const q = problem({ souls: 9000, minGreen: 0, minEhp: base * 1.2 });
    const rq = phase1(ds, q);
    expect(rq.best.ehp).toBeGreaterThanOrEqual(base * 1.2);
  });

  it('equals bruteForce on 20 random small problems in at least 18', () => {
    const r = rng(12345);
    let hits = 0;
    const misses: string[] = [];
    for (let i = 0; i < 20; i++) {
      const p = smallProblem(r);
      const bf = bruteForce(ds, p);
      const got = phase1(ds, p).best;
      if (got.value >= bf.value * (1 - 1e-9)) hits++;
      else misses.push(`#${i} ${p.req.heroKey} ${p.req.measure.kind} souls=${p.req.souls}: phase1 ${got.value} vs brute ${bf.value}`);
    }
    if (misses.length) console.log('phase1 misses:\n' + misses.join('\n'));
    console.log(`phase1 matched brute force on ${hits}/20`);
    expect(hits).toBeGreaterThanOrEqual(18);
  }, 180_000);

  it('is deterministic for a fixed problem', () => {
    const a = phase1(ds, real);
    const b = phase1(ds, real);
    expect(b.best).toEqual(a.best);
    expect(b.top).toEqual(a.top);
    expect(b.evaluated).toBe(a.evaluated);
  });

  it('top holds up to 5 distinct builds, best first', () => {
    const r = phase1(ds, real);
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
    const r = phase1(ds, real, { onProgress: (n) => seen.push(n) });
    expect(seen.length).toBeGreaterThan(0);
    const quick = phase1(ds, problem({ souls: 32000 }), { deadlineMs: 1 });
    expect(isSearchFeasible(real, r.best.items)).toBe(true);
    expect(quick.best.items.length).toBeGreaterThan(0);
  });
});
