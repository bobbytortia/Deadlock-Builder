import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { makeFixture } from '@fixture';
import type { CommunityBuild } from '@dbm/schema';
import raw from '../../../../testdata/community/build-256053.json';
import { clearCommunityCache, loadCommunity, useCommunityBuilds } from '../community/source';
import { reportStages, stageDraft, stageSettings, useStageReports } from '../community/useStages';
import { DatasetProvider, indexDataset } from '../data/dataset';
import { buildReducer, emptyBuild, toDraft } from '../state/build';
import { runEngine } from '../engine';
import snapshot from '@data/builds.json';

const days = { kind: 'days', days: 14 } as const;
const snapHeroCount = (id: number) => snapshot.builds.filter((b) => b.heroId === id).length;

const mkBuild = (id: number, heroId: number): unknown => {
  const c = JSON.parse(JSON.stringify((raw as unknown[])[0])) as { hero_build: { hero_build_id: number; hero_id: number } };
  c.hero_build.hero_build_id = id;
  c.hero_build.hero_id = heroId;
  return [c];
};
const json = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body }) as Response;

/** fetch mock: hero-build-stats lists `buildIds`; builds return content for the requested hero. */
function mockFetch(stats: (hero: number) => Promise<Response>) {
  const f = vi.fn(async (url: string) => {
    const u = new URL(url);
    if (u.pathname.endsWith('hero-build-stats')) return stats(Number(u.searchParams.get('hero_ids')));
    const id = Number(u.searchParams.get('build_id'));
    return json(mkBuild(id, Math.floor(id / 1000)));
  });
  vi.stubGlobal('fetch', f);
  return f;
}
const statsOf = (hero: number, n: number) =>
  json(Array.from({ length: n }, (_, i) => ({ hero_build_id: hero * 1000 + i, wins: 10, matches: 500 - i })));

beforeEach(() => {
  clearCommunityCache();
  sessionStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('useCommunityBuilds', () => {
  it('live success gives source live', async () => {
    mockFetch(async (h) => statsOf(h, 3));
    const { result } = renderHook(() => useCommunityBuilds(1, days));
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.source.kind).toBe('live');
    expect(result.current.builds).toHaveLength(3);
    expect(result.current.failedIds).toEqual([]);
  });

  it('stats failure falls back to the snapshot', async () => {
    mockFetch(async () => json({}, false));
    const { result } = renderHook(() => useCommunityBuilds(1, days));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.source.kind).toBe('snapshot');
    expect(result.current.builds).toHaveLength(snapHeroCount(1));
    expect(result.current.builds.length).toBeGreaterThan(0);
    expect(result.current.builds.every((b) => b.heroId === 1)).toBe(true);
  });

  it('every build failing falls back to the snapshot', async () => {
    const f = vi.fn(async (url: string) => {
      if (new URL(url).pathname.endsWith('hero-build-stats')) return statsOf(1, 2);
      return json({}, false);
    });
    vi.stubGlobal('fetch', f);
    const { result } = renderHook(() => useCommunityBuilds(1, days));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.source.kind).toBe('snapshot');
  });

  it('both fail gives an error and retry refetches', async () => {
    const f = mockFetch(async () => json({}, false));
    // Snapshot import fails by hero lookup? No: force it with an unknown hero id that has no snapshot rows is still a
    // snapshot. So make loadSnapshot throw by mocking the module.
    vi.doMock('@data/builds.json', () => {
      throw new Error('no snapshot');
    });
    vi.resetModules();
    const src = await import('../community/source');
    src.clearCommunityCache();
    const { result } = renderHook(() => src.useCommunityBuilds(1, days));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.source.kind).toBe('error');
    expect(result.current.builds).toEqual([]);
    const before = f.mock.calls.length;
    act(() => result.current.retry());
    await waitFor(() => expect(f.mock.calls.length).toBeGreaterThan(before));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    vi.doUnmock('@data/builds.json');
    vi.resetModules();
  });

  it('zero builds is ready and empty, not snapshot', async () => {
    mockFetch(async () => json([]));
    const { result } = renderHook(() => useCommunityBuilds(1, days));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.source.kind).toBe('live');
    expect(result.current.builds).toEqual([]);
  });

  it('switching hero drops the late response', async () => {
    let releaseA: (r: Response) => void = () => {};
    mockFetch((h) => (h === 1 ? new Promise<Response>((r) => (releaseA = r)) : Promise.resolve(statsOf(h, 2))));
    const { result, rerender } = renderHook(({ hero }) => useCommunityBuilds(hero, days), { initialProps: { hero: 1 } });
    rerender({ hero: 2 });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.builds.map((b) => b.heroId)).toEqual([2, 2]);
    await act(async () => {
      releaseA(statsOf(1, 4));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(result.current.builds.map((b) => b.heroId)).toEqual([2, 2]);
  });

  it('sessionStorage throwing is ignored', async () => {
    mockFetch(async (h) => statsOf(h, 2));
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useCommunityBuilds(1, days));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.source.kind).toBe('live');
    expect(result.current.builds).toHaveLength(2);
    get.mockRestore();
    set.mockRestore();
  });

  it('caches in memory and sessionStorage for an hour', async () => {
    const f = mockFetch(async (h) => statsOf(h, 1));
    const a = renderHook(() => useCommunityBuilds(1, days));
    await waitFor(() => expect(a.result.current.status).toBe('ready'));
    expect(sessionStorage.getItem('cb:v1:1:d14')).not.toBeNull();
    const calls = f.mock.calls.length;
    clearCommunityCache(); // memory gone, storage still there
    const b = renderHook(() => useCommunityBuilds(1, days));
    await waitFor(() => expect(b.result.current.status).toBe('ready'));
    expect(f.mock.calls.length).toBe(calls);
    expect(b.result.current.builds).toHaveLength(1);
  });
});

describe('request timeout', () => {
  it('a stats call that hangs for 8 s falls back to the snapshot', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((_u: string, init?: RequestInit) => new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('aborted'))))),
    );
    const p = loadCommunity(1, days, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(8001);
    const r = await p;
    expect(r.source.kind).toBe('snapshot');
  });
});

describe('stage numbers', () => {
  const dataset = makeFixture();
  const tesla = 811521119;
  const build: CommunityBuild = {
    id: 1, version: 1, heroId: 13, name: 'Test', description: null, language: 0,
    updatedAt: '2026-11-20T00:00:00.000Z', favorites: 0, stats: null,
    categories: [
      { name: 'Core', optional: false, items: [1000000002, 1000000001, tesla].map((itemId) => ({ itemId, imbueAbilityId: null, annotation: null })) },
      { name: 'Optional extras', optional: true, items: [{ itemId: 999, imbueAbilityId: null, annotation: null }] },
    ],
    abilityOrder: [],
  };
  const wrapper = ({ children }: { children: ReactNode }) => <DatasetProvider value={indexDataset(dataset)}>{children}</DatasetProvider>;

  it('stage numbers equal the calculator', () => {
    let left = buildReducer(emptyBuild(), { type: 'selectHero', heroKey: 'hero_haze' });
    left = buildReducer(left, { type: 'setCondition', id: 'global.target_parried', value: true });
    left = buildReducer(left, { type: 'setCondition', id: 'ability.ability_sleep_dagger.target_hit', value: true });
    left = buildReducer(left, { type: 'setCombat', patch: { distanceMeters: 15, headshotRate: 0.3 } });
    const settings = stageSettings(left, dataset);
    expect(settings.conditions).toEqual({ 'global.target_parried': true });

    const include = new Set<string>();
    const { result } = renderHook(() => useStageReports(build, settings, include), { wrapper });
    const late = result.current.stages.find((s) => s.id === 'late')!;
    expect(late.items.length).toBeGreaterThan(0);
    expect(result.current.skipped).toEqual(['Optional extras']);

    // Load the stage into a BuildState and run the calculator.
    let calc = buildReducer(emptyBuild(), { type: 'selectHero', heroKey: 'hero_haze' });
    calc = { ...calc, boons: late.boons, abilities: late.abilities, items: late.items, ...settings };
    const direct = runEngine(dataset, toDraft(calc)!);
    const staged = result.current.reports.late;
    expect(direct.status).toBe('ok');
    expect(staged.status).toBe('ok');
    if (direct.status === 'ok' && staged.status === 'ok') expect(staged.report.summary).toEqual(direct.report.summary);
    expect(stageDraft(dataset, build, late, settings)).toEqual(toDraft(calc));
    expect(Object.keys(reportStages(dataset, build, settings, include).reports)).toHaveLength(5);
  });
});
