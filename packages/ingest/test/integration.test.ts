/** Needs a populated `.cache` (live run or `src/seed-from-dir.ts`). Skipped otherwise. */
import { existsSync, readdirSync } from 'node:fs';
import { copyFile, cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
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

  /**
   * Fake network: serves ONLY api.php?prop=revisions. A request the stored cache holds (the Data and cited pages) is replayed;
   * the curated source pages were never cached, so they are answered from the registry, one revision ahead for `stalePage`.
   */
  /** A throwaway copy of the real cache: an online run stores its (synthesised) responses, which must not leak into the real one. */
  const cacheCopy = async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'dbm-cache-'));
    await cp(real.cacheDir, dir, { recursive: true });
    return dir;
  };
  const fakeWiki = (cacheDir: string, requested: string[], stalePage?: string) => {
    const stored = new HttpClient({ cacheDir, offline: true });
    const curatedRevid = new Map<string, number>();
    for (const c of [...Object.values(registry.abilities), ...Object.values(registry.items)]) curatedRevid.set(c.source.page, c.source.revid);
    return (async (input: string | URL | Request) => {
      const url = String(input);
      requested.push(url);
      if (!url.includes('prop=revisions')) throw new Error(`unexpected request: ${url}`);
      let body: string;
      try {
        body = (await stored.request(url, { expect: 'json' })).body.toString();
      } catch {
        const titles = (new URL(url).searchParams.get('titles') ?? '').split('|');
        const norm = titles.map((from) => ({ from, to: from.replace(/_/g, ' ') })).filter((n) => n.from !== n.to);
        const pages = titles.map((t) => ({
          title: t.replace(/_/g, ' '),
          revisions: [{ revid: (curatedRevid.get(t) ?? 1) + (t === stalePage ? 1 : 0), timestamp: '2026-12-01T00:00:00Z', comment: '' }],
        }));
        body = JSON.stringify({ query: { normalized: norm, pages } });
      }
      return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
  };
  const curatedPageCount = new Set([...Object.values(registry.abilities), ...Object.values(registry.items)].map((c) => c.source.page)).size;
  const titlesOf = (u: string) => (new URL(u).searchParams.get('titles') ?? '').split('|');

  it('second run: only revisions calls hit the network (the cached set, then the curated pages), and "dataset unchanged"', async () => {
    const paths = await tmpPaths();
    const requested: string[] = [];
    const cacheDir = await cacheCopy();
    const mk = () => new HttpClient({ cacheDir, fetchImpl: fakeWiki(cacheDir, requested), minIntervalMs: 0 });
    await seedIds(paths);
    const opts = { offline: false, crosscheck: false, images: false, force: false };
    const first = await runPipeline(opts, paths, { http: mk() });
    const second = await runPipeline(opts, paths, { http: mk() });
    // one call for the Data and cited pages, then the curated pages in chunks of at most 50 titles
    const calls = 1 + Math.ceil(curatedPageCount / 50);
    expect(first.networkRequests).toHaveLength(calls);
    expect(second.networkRequests).toHaveLength(calls);
    expect(second.networkRequests[0]).toContain('prop=revisions');
    expect(second.unchanged).toBe(true);
    expect(requested.every((u) => u.includes('prop=revisions'))).toBe(true);
    for (const u of second.networkRequests) expect(titlesOf(u).length).toBeLessThanOrEqual(50);
    // nothing is stale: every curated page is at its curated revision
    expect((second.report.warnings as string[]).filter((w) => w.startsWith('curation stale'))).toEqual([]);
    // Two full pipeline runs over the real cache; under full parallel `pnpm check` load this can exceed the 5 s default.
  }, 30000);

  it('online: a curated page edited since its curation is flagged as stale', async () => {
    const paths = await tmpPaths();
    await seedIds(paths);
    const page = registry.items['upgrade_enchanted_holsters']!.source.page; // Spellslinger
    const cacheDir = await cacheCopy();
    const http = new HttpClient({ cacheDir, fetchImpl: fakeWiki(cacheDir, [], page), minIntervalMs: 0 });
    const r = await runPipeline({ offline: false, crosscheck: false, images: false, force: false }, paths, { http });
    const stale = (r.report.warnings as string[]).filter((w) => w.startsWith('curation stale'));
    expect(stale).toHaveLength(1);
    expect(stale[0]).toContain(`page ${page}`);
    expect(stale[0]).toContain('item upgrade_enchanted_holsters');
  });

  it('offline and online runs list the same wikiPages (curated pages included) when nothing is stale', async () => {
    const paths = await tmpPaths();
    await seedIds(paths);
    const cacheDir = await cacheCopy();
    const http = new HttpClient({ cacheDir, fetchImpl: fakeWiki(cacheDir, []), minIntervalMs: 0 });
    await runPipeline({ offline: false, crosscheck: false, images: false, force: false }, paths, { http });
    const online = Dataset.parse(JSON.parse(await readFile(path.join(paths.dataDir, 'dataset.json'), 'utf8'))).meta.wikiPages;
    expect(online.length).toBeGreaterThan(22 + 50);
    await runPipeline({ offline: true, crosscheck: false, images: false, force: false }, paths);
    const offline = Dataset.parse(JSON.parse(await readFile(path.join(paths.dataDir, 'dataset.json'), 'utf8'))).meta.wikiPages;
    expect(offline).toEqual(online);
    // a fresh offline run (no earlier online dataset) still lists every curated page at its curated revision
    const paths2 = await tmpPaths();
    await seedIds(paths2);
    await runPipeline({ offline: true, crosscheck: false, images: false, force: false }, paths2);
    const fresh = Dataset.parse(JSON.parse(await readFile(path.join(paths2.dataDir, 'dataset.json'), 'utf8'))).meta.wikiPages;
    expect(fresh.map((w) => [w.title, w.revid])).toEqual(online.map((w) => [w.title, w.revid]));
  });

  it('offline: curated source pages are not requested; their revids come from the curation, and nothing is flagged stale', async () => {
    const paths = await tmpPaths();
    await seedIds(paths);
    const r = await runPipeline({ offline: true, crosscheck: false, images: false, force: false }, paths);
    expect(r.networkRequests).toEqual([]);
    expect((r.report.warnings as string[]).filter((w) => w.startsWith('curation stale'))).toEqual([]);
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
    for (const [key, c] of Object.entries(registry.abilities)) expect(ds.abilities.find((a) => a.key === key)?.modelStatus).toBe(c.modelStatus ?? 'curated');
    // no_damage and unmodelled registrations (Return Fire) carry their own status
    for (const [key, c] of Object.entries(registry.items)) expect(ds.items.find((i) => i.key === key)?.modelStatus).toBe(c.modelStatus ?? 'curated');
    expect(ds.globalConditions.map((c) => c.id)).toContain('global.target_parried');
  });
});
