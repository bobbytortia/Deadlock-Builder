import { describe, expect, it } from 'vitest';
import { computeBuild } from '../src/index.ts';
import { hasSnapshot, loadSnapshot } from './helpers.ts';

/** Small deterministic PRNG so the benchmark is repeatable. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe.skipIf(!hasSnapshot || process.env.DBM_SLOW === '1')('bench', () => {
  it('2000 random 12-item builds average < 0.5 ms', () => {
    const ds = loadSnapshot();
    const rnd = mulberry32(20261201);
    const builds = Array.from({ length: 2000 }, () => {
      const hero = ds.heroes[Math.floor(rnd() * ds.heroes.length)]!;
      const pool = ds.items.map((i) => i.key);
      const items: string[] = [];
      while (items.length < 12) items.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]!);
      return {
        heroKey: hero.key,
        boons: Math.floor(rnd() * 36),
        abilities: [0, 0, 0, 0] as [0, 0, 0, 0],
        items,
        combat: { distanceMeters: rnd() * 40, headshotRate: rnd() },
      };
    });
    for (const b of builds.slice(0, 50)) computeBuild(ds, b); // warm up
    const t0 = performance.now();
    for (const b of builds) computeBuild(ds, b);
    const avg = (performance.now() - t0) / builds.length;
    console.log(`bench: ${avg.toFixed(4)} ms/build over ${builds.length} builds`);
    expect(avg).toBeLessThan(0.5);
  });
});
