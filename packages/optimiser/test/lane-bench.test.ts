import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CommunityBuild, Dataset } from '@dbm/schema';
import { recommendLane } from '../src/lane/index.ts';
import type { LaneRequest } from '../src/lane/index.ts';
import { SETTINGS, loadDataset } from './helpers.ts';

// Spec lane-mode §6 performance: one recommendation per scenario in under 1,500 ms. Run with DBM_SLOW=1.
const slow = process.env.DBM_SLOW ? describe : describe.skip;
const LIMIT_MS = 1500;

slow('lane recommender bench', () => {
  const ds: Dataset = loadDataset();
  const snapshot = JSON.parse(readFileSync(new URL('../../../data/builds.json', import.meta.url), 'utf8')) as { builds: CommunityBuild[] };
  const mostPlayed = (heroKey: string): CommunityBuild | null => {
    const id = ds.heroes.find((h) => h.key === heroKey)!.id;
    let best: CommunityBuild | null = null;
    for (const b of snapshot.builds) if (b.heroId === id && (best === null || (b.stats?.matches ?? 0) > (best.stats?.matches ?? 0))) best = b;
    return best;
  };
  const req = (souls: number): LaneRequest => ({
    heroKey: 'hero_inferno',
    partnerKey: 'hero_haze',
    enemyKeys: ['hero_atlas', 'hero_lash'],
    souls,
    windowSeconds: 10,
    settings: SETTINGS,
    builds: Object.fromEntries(['hero_haze', 'hero_atlas', 'hero_lash'].map((k) => [k, mostPlayed(k)])),
  });

  for (const souls of [3000, 6000]) {
    it(`Infernus + Haze vs Abrams + Lash at ${souls} souls finishes under ${LIMIT_MS} ms`, () => {
      const t0 = performance.now();
      const r = recommendLane(ds, req(souls));
      const ms = performance.now() - t0;
      console.log(`lane bench ${souls} souls: ${ms.toFixed(0)} ms`);
      expect(r.status).toBe('ok');
      expect(ms).toBeLessThan(LIMIT_MS);
    });
  }
});
