/** Needs a populated `.cache` (live run or `src/seed-from-dir.ts`). Skipped otherwise. */
import { existsSync, readdirSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Dataset } from '@dbm/schema';
import { describe, expect, it } from 'vitest';
import { registry } from '../src/curation/index.ts';
import { HttpClient } from '../src/http.ts';
import { defaultPaths, runImagesOnly, runPipeline } from '../src/pipeline.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const real = defaultPaths(root);
const hasCache = existsSync(real.cacheDir) && readdirSync(real.cacheDir).length > 20;
const tmpPaths = async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dbm-int-'));
  return { ...real, dataDir: path.join(dir, 'data'), webPublic: path.join(dir, 'public') };
};
/** Seed the previous dataset so runs without API assets can carry ability ids over. */
const seedIds = async (paths: { dataDir: string }) => {
  await mkdir(paths.dataDir, { recursive: true });
  await copyFile(path.join(real.dataDir, 'dataset.json'), path.join(paths.dataDir, 'dataset.json'));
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
    await seedIds(paths);
    const opts = { offline: false, crosscheck: false, images: false, force: false };
    const first = await runPipeline(opts, paths, { http: mk() });
    const second = await runPipeline(opts, paths, { http: mk() });
    expect(first.networkRequests).toHaveLength(1);
    expect(second.networkRequests).toHaveLength(1);
    expect(second.networkRequests[0]).toContain('prop=revisions');
    expect(second.unchanged).toBe(true);
    expect(requested.every((u) => u.includes('prop=revisions'))).toBe(true);
  });

  it('no API assets and no previous ids: fails naming abilities, writes nothing', async () => {
    const paths = await tmpPaths();
    await expect(
      runPipeline({ offline: true, crosscheck: false, images: false, force: false }, paths),
    ).rejects.toThrow(/abilities have no id/);
    expect(existsSync(path.join(paths.dataDir, 'dataset.json'))).toBe(false);
  });

  it('offline run carries the previous report images block forward and marks resolvedThisRun false', async () => {
    const paths = await tmpPaths();
    await seedIds(paths);
    const prev = { source: 'deadlock-api', byType: { item: { downloaded: 3, unchanged: 9, missing: 1 } }, stale: [], bytesDownloaded: 1234 };
    await writeFile(path.join(paths.dataDir, 'ingest-report.json'), JSON.stringify({ images: prev }));
    await runPipeline({ offline: true, crosscheck: false, images: true, force: false }, paths);
    const rep = JSON.parse(await readFile(path.join(paths.dataDir, 'ingest-report.json'), 'utf8'));
    expect(rep.images).toEqual({ ...prev, resolvedThisRun: false });
  });

  it('runImagesOnly (offline, cached API assets) fills ability ids from the API list', async () => {
    const paths = await tmpPaths();
    await mkdir(paths.dataDir, { recursive: true });
    const ds = JSON.parse(await readFile(path.join(real.dataDir, 'dataset.json'), 'utf8'));
    for (const a of ds.abilities) a.id = null;
    await writeFile(path.join(paths.dataDir, 'dataset.json'), JSON.stringify(ds));
    await copyFile(path.join(real.dataDir, 'images.json'), path.join(paths.dataDir, 'images.json'));
    // images are already on disk (real webPublic), so nothing is downloaded or written there
    await runImagesOnly({ force: false, offline: true }, { ...paths, webPublic: real.webPublic });
    const out = Dataset.parse(JSON.parse(await readFile(path.join(paths.dataDir, 'dataset.json'), 'utf8')));
    const ids = out.abilities.map((a) => a.id);
    expect(ids.every((i) => typeof i === 'number')).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every curated prop reference exists on the real normalised owner', async () => {
    const paths = await tmpPaths();
    await seedIds(paths);
    await runPipeline({ offline: true, crosscheck: false, images: false, force: false }, paths);
    const ds = Dataset.parse(JSON.parse(await readFile(path.join(paths.dataDir, 'dataset.json'), 'utf8')));
    // Dataset's own refinement already checks refs for every owner; this additionally pins the curated set.
    for (const key of Object.keys(registry.abilities)) expect(ds.abilities.find((a) => a.key === key)?.modelStatus).toBe('curated');
    for (const key of Object.keys(registry.items)) expect(ds.items.find((i) => i.key === key)?.modelStatus).toBe('curated');
    expect(ds.globalConditions.map((c) => c.id)).toContain('global.target_parried');
  });
});
