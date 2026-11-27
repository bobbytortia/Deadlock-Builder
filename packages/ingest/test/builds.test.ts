import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CommunityBuildsFile } from '@dbm/schema';
import { runBuildsOnly } from '../src/builds.ts';
import { HttpClient } from '../src/http.ts';
import { runBuildsStep, type Paths } from '../src/pipeline.ts';

async function setup(heroIds: number[]): Promise<Paths> {
  const root = await mkdtemp(path.join(tmpdir(), 'dbm-builds-'));
  const dataDir = path.join(root, 'data');
  await mkdir(dataDir, { recursive: true });
  await writeFile(path.join(dataDir, 'dataset.json'), JSON.stringify({ heroes: heroIds.map((id) => ({ id })) }));
  return { root, cacheDir: path.join(root, 'cache'), dataDir, webPublic: path.join(root, 'web'), mechanicsMd: '' };
}

const entry = (id: number) => ({
  hero_build_id: id,
  wins: 60,
  losses: 40,
  matches: 100,
  players: 50,
  total_kills: 1,
  total_deaths: 1,
  total_assists: 1,
});
const statsFor = (ids: number[]) => ids.map((id) => entry(id));
const rawBuild = (id: number, heroId: number) => ({
  hero_build: {
    hero_build_id: id,
    hero_id: heroId,
    version: 1,
    language: 0,
    name: `b${id}`,
    description: 'd',
    origin_build_id: null,
    last_updated_timestamp: 1700000000,
    publish_timestamp: 1700000000,
    details: { mod_categories: [], ability_order: { currency_changes: [] } },
  },
  num_favorites: 1,
  num_weekly_favorites: 1,
  num_daily_favorites: 1,
  rollup_category: 0,
});

describe('runBuildsOnly', () => {
  it('hero with no builds is logged, not fatal', async () => {
    const paths = await setup([1, 2]);
    const logs: string[] = [];
    const get = async (url: string): Promise<unknown> => {
      if (url.includes('hero-build-stats')) return url.includes('hero_ids=2') ? [] : statsFor([]);
      throw new Error('unexpected ' + url);
    };
    const r = await runBuildsOnly(paths, (m) => logs.push(m), { get });
    expect(r).toEqual({ heroes: 2, builds: 0, failed: [] });
    expect(logs.join('\n')).toMatch(/hero 1.*0 builds/);
    expect(existsSync(path.join(paths.dataDir, 'builds.json'))).toBe(true);
  });

  it('all heroes failing throws and writes nothing', async () => {
    const paths = await setup([1, 2]);
    const get = async (): Promise<unknown> => {
      throw new Error('boom');
    };
    await expect(runBuildsOnly(paths, () => {}, { get })).rejects.toThrow(/every hero|all heroes/i);
    expect(existsSync(path.join(paths.dataDir, 'builds.json'))).toBe(false);
  });

  it('one failing hero is logged, others kept', async () => {
    const paths = await setup([1, 2]);
    const get = async (url: string): Promise<unknown> => {
      if (url.includes('hero_ids=1&')) throw new Error('boom');
      return statsFor([]);
    };
    const r = await runBuildsOnly(paths, () => {}, { get });
    expect(r.heroes).toBe(1);
  });

  it('writes a valid builds.json from fixtures', async () => {
    const paths = await setup([1]);
    const get = async (url: string): Promise<unknown> => {
      if (url.includes('hero-build-stats')) return statsFor([11, 12]);
      const m = /build_id=(\d+)/.exec(url);
      if (m && m[1] === '12') throw new Error('gone');
      if (m) return [rawBuild(Number(m[1]), 1)];
      throw new Error('unexpected ' + url);
    };
    const r = await runBuildsOnly(paths, () => {}, { get, nowMs: Date.parse('2026-11-27T00:00:00Z') });
    expect(r).toEqual({ heroes: 1, builds: 1, failed: [12] });
    const file = CommunityBuildsFile.parse(JSON.parse(await readFile(path.join(paths.dataDir, 'builds.json'), 'utf8')));
    expect(file.meta).toEqual({ fetchedAt: '2026-11-27T00:00:00.000Z', windowDays: 14, source: 'deadlock-api' });
    expect(file.builds.map((b) => b.id)).toEqual([11]);
    expect(existsSync(path.join(paths.dataDir, 'builds.json.tmp'))).toBe(false);
  });

  it('drops a build whose own heroId is another hero', async () => {
    const paths = await setup([1]);
    const get = async (url: string): Promise<unknown> => {
      if (url.includes('hero-build-stats')) return statsFor([11, 12]);
      const m = /build_id=(\d+)/.exec(url);
      return [rawBuild(Number(m![1]), m![1] === '12' ? 2 : 1)];
    };
    const r = await runBuildsOnly(paths, () => {}, { get });
    expect(r.builds).toBe(1);
  });
});

describe('runBuildsStep (full ingest)', () => {
  it('offline run skips the builds step entirely', async () => {
    const paths = await setup([1]);
    const logs: string[] = [];
    const warnings: string[] = [];
    const http = new HttpClient({ cacheDir: paths.cacheDir, offline: true });
    const out = await runBuildsStep({ builds: true, offline: true, force: false }, paths, (m) => logs.push(m), http, warnings);
    expect(out).toMatch(/skipped/);
    expect(logs.join('\n')).toMatch(/skipped/);
    expect(warnings).toEqual([]);
    expect(existsSync(path.join(paths.dataDir, 'builds.json'))).toBe(false);
  });

  it('a builds failure warns, does not throw, and keeps the previous builds.json', async () => {
    const paths = await setup([1]);
    const prev = '{"previous":true}';
    await writeFile(path.join(paths.dataDir, 'builds.json'), prev);
    const fetchImpl = (async () => {
      throw new Error('network down');
    }) as typeof fetch;
    const http = new HttpClient({ cacheDir: paths.cacheDir, fetchImpl, minIntervalMs: 0, backoffMs: [], sleep: async () => {} });
    const warnings: string[] = [];
    const out = await runBuildsStep({ builds: true, offline: false, force: false }, paths, () => {}, http, warnings);
    expect(out).toMatch(/FAILED/);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/community builds step failed/);
    expect(await readFile(path.join(paths.dataDir, 'builds.json'), 'utf8')).toBe(prev);
  });
});
