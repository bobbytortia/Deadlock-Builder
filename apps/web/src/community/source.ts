/** Community builds source: live deadlock-api first, bundled snapshot as fallback (spec §5.1, §5.3). */
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchTopBuilds, type BuildWindow, type Getter } from '@dbm/builds';
import type { CommunityBuild, CommunityBuildsFile } from '@dbm/schema';

export type Source =
  | { kind: 'live'; fetchedAt: number }
  | { kind: 'snapshot'; fetchedAt: string }
  | { kind: 'error'; message: string };

export interface CommunityResult {
  source: Source;
  builds: CommunityBuild[];
  failedIds: number[];
}

export const REQUEST_TIMEOUT_MS = 8000;
export const CACHE_TTL_MS = 60 * 60 * 1000;

/** Community builds' "Since patch" window: from 00:00 UTC on the dataset's game update date. Also the Lane tab's match data window. */
export const sincePatchWindow = (gameUpdate: string): BuildWindow => ({ kind: 'sincePatch', sinceIso: `${gameUpdate}T00:00:00Z` });

export const windowKey = (w: BuildWindow): string => (w.kind === 'days' ? `d${w.days}` : `p${w.sinceIso}`);
export const cacheKey = (heroId: number, w: BuildWindow): string => `cb:v1:${heroId}:${windowKey(w)}`;

/** fetch + JSON with a per-request timeout, combined with the caller's signal. */
export const browserGetter: Getter = async (url, signal) => {
  const ctl = new AbortController();
  const onAbort = () => ctl.abort(signal?.reason);
  if (signal?.aborted) ctl.abort(signal.reason);
  else signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => ctl.abort(new Error('request timed out')), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
};

interface CacheEntry {
  at: number;
  builds: CommunityBuild[];
  failedIds: number[];
}
const memory = new Map<string, CacheEntry>();

/** Test hook: forget the in-memory cache. */
export function clearCommunityCache(): void {
  memory.clear();
}

function readCache(key: string, now: number): CacheEntry | null {
  const fresh = (e: CacheEntry | undefined): e is CacheEntry => e !== undefined && now - e.at < CACHE_TTL_MS;
  const m = memory.get(key);
  if (fresh(m)) return m;
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) {
      const e = JSON.parse(raw) as CacheEntry;
      if (fresh(e) && Array.isArray(e.builds) && Array.isArray(e.failedIds)) {
        memory.set(key, e);
        return e;
      }
    }
  } catch {
    /* storage unavailable or corrupt: ignore */
  }
  return null;
}

function writeCache(key: string, entry: CacheEntry): void {
  memory.set(key, entry);
  try {
    sessionStorage.setItem(key, JSON.stringify(entry));
  } catch {
    /* storage full or blocked: memory cache still works */
  }
}

export function dropCache(key: string): void {
  memory.delete(key);
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

async function loadSnapshot(heroId: number): Promise<CommunityResult> {
  const mod = await import('@data/builds.json');
  const file = mod.default as unknown as CommunityBuildsFile;
  return {
    source: { kind: 'snapshot', fetchedAt: file.meta.fetchedAt },
    builds: file.builds.filter((b) => b.heroId === heroId),
    failedIds: [],
  };
}

export interface LoadDeps {
  get?: Getter;
  now?: () => number;
}

/** Live first; snapshot when the stats call fails or every build fails; zero builds from a good call stays live. */
export async function loadCommunity(
  heroId: number,
  w: BuildWindow,
  signal: AbortSignal,
  deps: LoadDeps = {},
): Promise<CommunityResult> {
  const now = deps.now ?? Date.now;
  const key = cacheKey(heroId, w);
  const hit = readCache(key, now());
  if (hit) return { source: { kind: 'live', fetchedAt: hit.at }, builds: hit.builds, failedIds: hit.failedIds };

  try {
    const r = await fetchTopBuilds(heroId, w, deps.get ?? browserGetter, { signal, nowMs: now() });
    if (signal.aborted) throw signal.reason ?? new Error('aborted');
    if (r.builds.length === 0 && r.failedIds.length > 0) throw new Error('every build failed to load');
    const at = now();
    writeCache(key, { at, builds: r.builds, failedIds: r.failedIds });
    return { source: { kind: 'live', fetchedAt: at }, builds: r.builds, failedIds: r.failedIds };
  } catch (e) {
    if (signal.aborted) throw e;
  }
  try {
    return await loadSnapshot(heroId);
  } catch (e) {
    return { source: { kind: 'error', message: e instanceof Error ? e.message : String(e) }, builds: [], failedIds: [] };
  }
}

export interface CommunityBuildsState extends CommunityResult {
  status: 'loading' | 'ready';
  retry(): void;
}

export function useCommunityBuilds(heroId: number, buildWindow: BuildWindow): CommunityBuildsState {
  const key = cacheKey(heroId, buildWindow);
  const windowRef = useRef(buildWindow);
  windowRef.current = buildWindow;
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState<{ key: string; attempt: number; result: CommunityResult } | null>(null);

  useEffect(() => {
    const ctl = new AbortController();
    loadCommunity(heroId, windowRef.current, ctl.signal).then(
      (result) => {
        if (!ctl.signal.aborted) setDone({ key, attempt, result });
      },
      () => {
        /* aborted: a newer key owns the state */
      },
    );
    return () => ctl.abort();
  }, [heroId, key, attempt]);

  const retry = useCallback(() => {
    dropCache(key);
    setAttempt((n) => n + 1);
  }, [key]);

  if (done && done.key === key && done.attempt === attempt) return { status: 'ready', ...done.result, retry };
  return { status: 'loading', source: { kind: 'error', message: 'loading' }, builds: [], failedIds: [], retry };
}
