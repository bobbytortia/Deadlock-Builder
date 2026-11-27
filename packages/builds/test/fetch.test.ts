import { describe, expect, it } from 'vitest';
import build256053 from '../../../testdata/community/build-256053.json';
import { CommunityDataError, buildUrl, fetchTopBuilds, statsUrl } from '../src/index.ts';

const NOW = 1_800_000_000_000;
const days = { kind: 'days', days: 14 } as const;
const base = (build256053 as unknown[])[0] as { hero_build: { hero_build_id: number } };

const mkBuild = (id: number): unknown => {
  const c = JSON.parse(JSON.stringify(base)) as typeof base;
  c.hero_build.hero_build_id = id;
  return [c];
};
const mkStats = (n: number): unknown =>
  Array.from({ length: n }, (_, i) => ({ hero_build_id: 1000 + i, wins: 10, matches: 500 - i }));
const idOf = (url: string): number => Number(new URL(url).searchParams.get('build_id'));
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 1));

describe('urls', () => {
  it('statsUrl for days', () => {
    expect(statsUrl(1, days, NOW)).toBe(
      `https://api.deadlock-api.com/v1/analytics/hero-build-stats?hero_ids=1&min_matches=100&min_unix_timestamp=${Math.floor((Math.floor(NOW / 1000) - 14 * 86400) / 86400) * 86400}`,
    );
  });
  it('statsUrl for sincePatch', () => {
    const iso = '2026-11-01T00:00:00.000Z';
    expect(statsUrl(2, { kind: 'sincePatch', sinceIso: iso }, NOW)).toContain(
      `hero_ids=2&min_matches=100&min_unix_timestamp=${Date.parse(iso) / 1000}`,
    );
  });
  it('buildUrl', () => {
    expect(buildUrl(7)).toBe('https://api.deadlock-api.com/v1/builds?build_id=7&only_latest=true');
  });
});

describe('fetchTopBuilds', () => {
  it('fetches the top 10, at most 4 in flight, keeping stats order', async () => {
    let inflight = 0;
    let peak = 0;
    const get = async (url: string): Promise<unknown> => {
      if (url.includes('hero-build-stats')) return mkStats(12);
      inflight++;
      peak = Math.max(peak, inflight);
      await tick();
      inflight--;
      return mkBuild(idOf(url));
    };
    const r = await fetchTopBuilds(1, days, get, { nowMs: NOW });
    expect(r.failedIds).toEqual([]);
    expect(r.builds.map((b) => b.id)).toEqual(Array.from({ length: 10 }, (_, i) => 1000 + i));
    expect(r.builds[0]!.stats).toEqual({ matches: 500, wins: 10, windowDays: 14 });
    expect(peak).toBeLessThanOrEqual(4);
    expect(peak).toBeGreaterThan(1);
  });

  it('computes windowDays for sincePatch', async () => {
    const get = async (url: string): Promise<unknown> =>
      url.includes('hero-build-stats') ? mkStats(1) : mkBuild(idOf(url));
    const since = new Date(NOW - 2.5 * 86400000).toISOString();
    const r = await fetchTopBuilds(1, { kind: 'sincePatch', sinceIso: since }, get, { nowMs: NOW });
    expect(r.builds[0]!.stats!.windowDays).toBe(3);
  });

  it('one failed build goes to failedIds', async () => {
    const get = async (url: string): Promise<unknown> => {
      if (url.includes('hero-build-stats')) return mkStats(5);
      const id = idOf(url);
      if (id === 1001) throw new Error('boom');
      if (id === 1003) return [];
      return mkBuild(id);
    };
    const r = await fetchTopBuilds(1, days, get, { nowMs: NOW });
    expect(r.failedIds).toEqual([1001, 1003]);
    expect(r.builds.map((b) => b.id)).toEqual([1000, 1002, 1004]);
  });

  it('drops builds belonging to another hero into droppedIds, not failedIds', async () => {
    const get = async (url: string): Promise<unknown> => {
      if (url.includes('hero-build-stats')) return mkStats(3);
      const id = idOf(url);
      const b = mkBuild(id) as Array<{ hero_build: { hero_id: number } }>;
      if (id === 1001) b[0]!.hero_build.hero_id = 2;
      return b;
    };
    const r = await fetchTopBuilds(1, days, get, { nowMs: NOW });
    expect(r.droppedIds).toEqual([1001]);
    expect(r.failedIds).toEqual([]);
    expect(r.builds.map((b) => b.id)).toEqual([1000, 1002]);
  });
  it('HTML from stats throws CommunityDataError', async () => {
    const get = async (): Promise<unknown> => '<!doctype html><html></html>';
    await expect(fetchTopBuilds(1, days, get, { nowMs: NOW })).rejects.toBeInstanceOf(CommunityDataError);
  });

  it('stats getter failure throws CommunityDataError', async () => {
    const get = async (): Promise<unknown> => {
      throw new Error('network');
    };
    await expect(fetchTopBuilds(1, days, get, { nowMs: NOW })).rejects.toBeInstanceOf(CommunityDataError);
  });

  it('abort stops further requests', async () => {
    const ac = new AbortController();
    let buildCalls = 0;
    const get = async (url: string): Promise<unknown> => {
      if (url.includes('hero-build-stats')) return mkStats(10);
      buildCalls++;
      ac.abort();
      await tick();
      return mkBuild(idOf(url));
    };
    await expect(fetchTopBuilds(1, days, get, { nowMs: NOW, signal: ac.signal })).rejects.toThrow();
    expect(buildCalls).toBeLessThanOrEqual(4);
  });
});
