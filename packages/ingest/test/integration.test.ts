/** Needs a populated `.cache` (live run or `src/seed-from-dir.ts`). Skipped otherwise. */
import { existsSync, readdirSync } from 'node:fs';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Dataset } from '@dbm/schema';
import { describe, expect, it } from 'vitest';
import { registry } from '../src/curation/index.ts';
import { HttpClient } from '../src/http.ts';
import { defaultPaths, runPipeline } from '../src/pipeline.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const real = defaultPaths(root);
const hasCache = existsSync(real.cacheDir) && readdirSync(real.cacheDir).length > 20;
const tmpPaths = async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dbm-int-'));
  return { ...real, dataDir: path.join(dir, 'data'), webPublic: path.join(dir, 'public') };
};

describe.skipIf(!hasCache)('integration on cached data', () => {
  it('end to end (offline): Dataset.parse accepts the output; counts and cross-check', async () => {
    const paths = await tmpPaths();
    const r = await runPipeline({ offline: true, crosscheck: true, images: false, force: false }, paths);
    expect(r.networkRequests).toEqual([]);
    const ds = Dataset.parse(JSON.parse(await readFile(path.join(paths.dataDir, 'dataset.json'), 'utf8')));
    expect(ds.heroes).toHaveLength(44);
    expect(ds.abilities).toHaveLength(176);
    expect(ds.items).toHaveLength(156);
    expect(ds.levels).toHaveLength(36);
    expect(ds.levels.at(-1)?.boons).toBe(35);
    expect(ds.meta.crosscheck).toMatchObject({ ran: true, damageMismatches: 0 });
    expect(ds.heroes.map((h) => h.key)).toEqual(expect.arrayContaining(['hero_baba', 'hero_artist']));
    expect(ds.heroes.find((h) => h.key === 'hero_werewolf')?.forms).toHaveLength(1);
    // Standard mode only: no Street Brawl / corrupted blocks anywhere
    const s = JSON.stringify(ds);
    expect(s).not.toContain('PropertyUpgrades');
    expect(s).not.toContain('CorruptedUpgrades');
    expect(ds.items.every((i) => [800, 1600, 3200, 6400].includes(i.cost))).toBe(true);
  });

  it('second run: only the revisions call hits the network, and "dataset unchanged"', async () => {
    const paths = await tmpPaths();
    // Fake network: serves ONLY api.php?prop=revisions from the stored response; any other request fails the test.
    const stored = new HttpClient({ cacheDir: real.cacheDir, offline: true });
    const requested: string[] = [];
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input);
      requested.push(url);
      if (!url.includes('prop=revisions')) throw new Error(`unexpected request: ${url}`);
      const body = (await stored.request(url, { expect: 'json' })).body;
      return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    const mk = () => new HttpClient({ cacheDir: real.cacheDir, fetchImpl, minIntervalMs: 0 });
    const opts = { offline: false, crosscheck: false, images: false, force: false };
    const first = await runPipeline(opts, paths, { http: mk() });
    const second = await runPipeline(opts, paths, { http: mk() });
    expect(first.networkRequests).toHaveLength(1);
    expect(second.networkRequests).toHaveLength(1);
    expect(second.networkRequests[0]).toContain('prop=revisions');
    expect(second.unchanged).toBe(true);
    expect(requested.every((u) => u.includes('prop=revisions'))).toBe(true);
  });

  it('every curated prop reference exists on the real normalised owner', async () => {
    const paths = await tmpPaths();
    await runPipeline({ offline: true, crosscheck: false, images: false, force: false }, paths);
    const ds = Dataset.parse(JSON.parse(await readFile(path.join(paths.dataDir, 'dataset.json'), 'utf8')));
    // Dataset's own refinement already checks refs for every owner; this additionally pins the curated set.
    for (const key of Object.keys(registry.abilities)) expect(ds.abilities.find((a) => a.key === key)?.modelStatus).toBe('curated');
    for (const key of Object.keys(registry.items)) expect(ds.items.find((i) => i.key === key)?.modelStatus).toBe('curated');
    expect(ds.globalConditions.map((c) => c.id)).toContain('global.target_parried');
  });
});
