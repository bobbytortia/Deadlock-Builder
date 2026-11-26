/**
 * One-off dev helper: fills `.cache` from a directory of previously downloaded raw files (the discovery cache),
 * through the normal http/cache code path, so `pnpm ingest --offline` can run without network.
 *
 *   tsx src/seed-from-dir.ts <dir>
 *
 * <dir> must contain HeroData.json AbilityData.json AbilityCards.json ItemData.json ItemCards.json HeroReleases.json
 * SoulUnlockData.json ItemInvestmentData.json LatestUpdate.json, revs.json + mech_revs.json (MediaWiki revision
 * responses), and optionally dapi_heroes.json / dapi_items.json / dapi_versions.json. `Data:Lang en.json` is not
 * available there, so it is reported missing (no revision recorded, descriptions null, a warning in the report).
 * Nothing is fetched from the network.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpClient } from './http.ts';
import { defaultPaths, runPipeline } from './pipeline.ts';

const dir = process.argv[2];
if (!dir) {
  console.error('usage: tsx src/seed-from-dir.ts <dir>');
  process.exit(1);
}

interface Rev {
  revid: number;
  timestamp: string;
  comment?: string;
}
const revs = new Map<string, Rev>();
for (const f of ['revs.json', 'mech_revs.json']) {
  const j = JSON.parse(await readFile(path.join(dir, f), 'utf8')) as {
    query: { pages: Record<string, { title: string; revisions: Rev[] }> };
  };
  for (const p of Object.values(j.query.pages)) {
    const r = p.revisions[0];
    if (r) revs.set(p.title, { revid: r.revid, timestamp: r.timestamp, comment: r.comment ?? '' });
  }
}

const fileOf = (title: string) => (title === 'Data:Lang en.json' ? null : title.replace(/^Data:/, ''));
const json = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });

const fakeFetch = (async (input: string | URL | Request) => {
  const u = new URL(String(input));
  if (u.hostname === 'deadlock.wiki' && u.pathname === '/api.php') {
    const titles = (u.searchParams.get('titles') ?? '').split('|');
    const pages = titles.map((t) => {
      const r = revs.get(t);
      return r
        ? { title: t, revisions: [{ revid: r.revid, timestamp: r.timestamp, comment: r.comment }] }
        : { title: t, missing: true };
    });
    return json(JSON.stringify({ batchcomplete: true, query: { pages } }));
  }
  if (u.hostname === 'deadlock.wiki' && u.pathname === '/index.php') {
    const title = u.searchParams.get('title') ?? '';
    return json(await readFile(path.join(dir, fileOf(title) ?? ''), 'utf8'));
  }
  if (u.hostname === 'api.deadlock-api.com') {
    const f = { '/v1/assets/heroes': 'dapi_heroes.json', '/v1/assets/items': 'dapi_items.json', '/v1/assets/versions': 'dapi_versions.json' }[u.pathname];
    if (f) return json(await readFile(path.join(dir, f), 'utf8'));
  }
  return new Response('not found', { status: 404 });
}) as typeof fetch;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const paths = defaultPaths(root);
const http = new HttpClient({ cacheDir: paths.cacheDir, fetchImpl: fakeFetch, minIntervalMs: 0, force: true });
// Populate the cache by running the real pipeline against the fake server (this also writes data/*.json, from the seed).
const r = await runPipeline({ offline: false, crosscheck: true, images: false, force: true }, paths, { http });
console.log('seeded cache;', r.summary, `(${http.stats.network} fake requests)`);
