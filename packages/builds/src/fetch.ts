/** Fetches a hero's top community builds via an injected getter. Pure apart from the getter. */
import type { BuildStats, CommunityBuild } from '@dbm/schema';
import { CommunityDataError, normaliseBuild, topBuildIds } from './normalise.ts';

export type Getter = (url: string, signal?: AbortSignal) => Promise<unknown>;
export type BuildWindow = { kind: 'days'; days: 14 } | { kind: 'sincePatch'; sinceIso: string };

const API = 'https://api.deadlock-api.com/v1';
const DAY_MS = 86_400_000;

const sinceSeconds = (w: BuildWindow, nowMs: number): number =>
  w.kind === 'days' ? Math.floor((Math.floor(nowMs / 1000) - w.days * 86400) / 86400) * 86400 : Math.floor(Date.parse(w.sinceIso) / 1000);

const windowDays = (w: BuildWindow, nowMs: number): number =>
  w.kind === 'days' ? w.days : Math.max(1, Math.ceil((nowMs - Date.parse(w.sinceIso)) / DAY_MS));

export function statsUrl(heroId: number, window: BuildWindow, nowMs: number): string {
  return `${API}/analytics/hero-build-stats?hero_ids=${heroId}&min_matches=100&min_unix_timestamp=${sinceSeconds(window, nowMs)}`;
}

export function buildUrl(buildId: number): string {
  return `${API}/builds?build_id=${buildId}&only_latest=true`;
}

export async function fetchTopBuilds(
  heroId: number,
  window: BuildWindow,
  get: Getter,
  opts: { signal?: AbortSignal; concurrency?: number; nowMs?: number } = {},
): Promise<{ builds: CommunityBuild[]; failedIds: number[]; droppedIds: number[] }> {
  const nowMs = opts.nowMs ?? Date.now();
  const { signal } = opts;
  const concurrency = Math.max(1, opts.concurrency ?? 4);

  let rawStats: unknown;
  try {
    rawStats = await get(statsUrl(heroId, window, nowMs), signal);
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new CommunityDataError(`hero-build-stats request failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  const top = topBuildIds(rawStats, 10);
  const wd = windowDays(window, nowMs);

  const results: Array<CommunityBuild | null> = top.map(() => null);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (!signal?.aborted) {
      const i = next++;
      const entry = top[i];
      if (!entry) return;
      try {
        const raw = await get(buildUrl(entry.id), signal);
        const el = Array.isArray(raw)
          ? raw.find((x: unknown) => (x as { hero_build?: { hero_build_id?: unknown } } | null)?.hero_build?.hero_build_id === entry.id)
          : undefined;
        const stats: BuildStats = { ...entry.stats, windowDays: wd };
        results[i] = el === undefined ? null : normaliseBuild(el, stats);
      } catch {
        results[i] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, top.length) }, worker));
  if (signal?.aborted) throw signal.reason ?? new Error('aborted');

  const builds: CommunityBuild[] = [];
  const failedIds: number[] = [];
  const droppedIds: number[] = [];
  top.forEach((t, i) => {
    const b = results[i];
    if (!b) failedIds.push(t.id);
    else if (b.heroId !== heroId) droppedIds.push(t.id); // stats can list a build re-assigned to another hero
    else builds.push(b);
  });
  return { builds, failedIds, droppedIds };
}
