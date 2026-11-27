/** Community builds snapshot (`--builds-only`): top builds per hero from api.deadlock-api.com → data/builds.json. */
import path from 'node:path';
import { CommunityBuildsFile, type CommunityBuild } from '@dbm/schema';
import { fetchTopBuilds, type Getter } from '@dbm/builds';
import { IngestError } from './errors.ts';
import { HttpClient } from './http.ts';
import type { Paths } from './pipeline.ts';
import { readJsonIfExists, writeAll } from './write.ts';

/** Live JSON is reused for at most an hour (same host policy as the asset fetch, but shorter); `--force` bypasses it. */
const LIVE_MAX_AGE_MS = 3_600_000;

export interface BuildsDeps {
  http?: HttpClient;
  /** Test seam: replaces the HttpClient-backed getter. */
  get?: Getter;
  nowMs?: number;
  force?: boolean;
  offline?: boolean;
}

export interface BuildsResult {
  heroes: number;
  builds: number;
  failed: number[];
}

export async function runBuildsOnly(
  paths: Paths,
  log: (m: string) => void,
  deps: BuildsDeps = {},
): Promise<BuildsResult> {
  const datasetPath = path.join(paths.dataDir, 'dataset.json');
  const old = await readJsonIfExists(datasetPath);
  if (old === null) throw new IngestError(`builds need an existing ${datasetPath}; run a full ingest first`);
  const rawHeroes = (old as { heroes?: unknown }).heroes;
  const heroIds = Array.isArray(rawHeroes) ? rawHeroes.map((h) => (h as { id?: unknown }).id) : [];
  if (heroIds.length === 0 || !heroIds.every((id): id is number => Number.isInteger(id)))
    throw new IngestError(`${datasetPath} has no usable heroes[].id list`);

  const http =
    deps.http ?? new HttpClient({ cacheDir: paths.cacheDir, offline: deps.offline ?? false, force: deps.force ?? false, log });
  const get: Getter =
    deps.get ?? ((url) => http.json(url, { maxAgeMs: LIVE_MAX_AGE_MS }));
  const nowMs = deps.nowMs ?? Date.now();

  const builds: CommunityBuild[] = [];
  const failed: number[] = [];
  let okHeroes = 0;
  const failedHeroes: number[] = [];
  for (const heroId of heroIds) {
    try {
      const r = await fetchTopBuilds(heroId, { kind: 'days', days: 14 }, get, { concurrency: 1, nowMs });
      okHeroes++;
      builds.push(...r.builds);
      failed.push(...r.failedIds);
      if (r.droppedIds.length) log(`hero ${heroId}: dropped ${r.droppedIds.length} build(s) belonging to another hero: ${r.droppedIds.join(', ')}`);
      log(`hero ${heroId}: ${r.builds.length} builds${r.builds.length === 0 ? ' (none qualified)' : ''}${r.failedIds.length ? `, failed ids ${r.failedIds.join(',')}` : ''}`);
    } catch (e) {
      failedHeroes.push(heroId);
      log(`hero ${heroId}: FAILED (${(e as Error).message})`);
    }
  }
  if (okHeroes === 0) throw new IngestError(`community builds: all heroes failed (${failedHeroes.length}/${heroIds.length}); nothing written`);

  const parsed = CommunityBuildsFile.safeParse({
    meta: { fetchedAt: new Date(nowMs).toISOString(), windowDays: 14, source: 'deadlock-api' },
    builds,
  });
  if (!parsed.success) {
    const lines = parsed.error.issues.slice(0, 40).map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new IngestError(`CommunityBuildsFile.parse failed:\n${lines.join('\n')}`);
  }
  // Compact, and annotations are not shown by the UI: null them to keep the file small.
  const slim = {
    ...parsed.data,
    builds: parsed.data.builds.map((b) => ({
      ...b,
      categories: b.categories.map((c) => ({ ...c, items: c.items.map((i) => ({ ...i, annotation: null })) })),
    })),
  };
  const out = CommunityBuildsFile.parse(slim);
  await writeAll([{ path: path.join(paths.dataDir, 'builds.json'), content: JSON.stringify(out) + '\n' }]);
  if (failedHeroes.length) log(`heroes failed: ${failedHeroes.join(',')}`);
  return { heroes: okHeroes, builds: builds.length, failed };
}
