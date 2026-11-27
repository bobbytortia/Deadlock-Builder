import { describe, expect, it } from 'vitest';
import build256053 from '../../../testdata/community/build-256053.json';
import buildMalformed from '../../../testdata/community/build-malformed.json';
import statsHero1 from '../../../testdata/community/stats-hero1.json';
import { CommunityBuild } from '@dbm/schema';
import { CommunityDataError, isOptionalCategory, normaliseBuild, topBuildIds } from '../src/index.ts';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const raw: unknown = (build256053 as unknown[])[0];
const stats = { matches: 1000, wins: 520, windowDays: 14 };

describe('normaliseBuild', () => {
  it('normalises build 256053', () => {
    const b = normaliseBuild(raw, stats)!;
    expect(b.name).toBe('SN|P3R : Molten Fury');
    expect(b.heroId).toBe(1);
    expect(b.id).toBe(256053);
    expect(b.stats).toEqual(stats);
    expect(b.categories).toHaveLength(10);
    expect(b.categories[0]).toMatchObject({ name: '1. Early', optional: false });
    expect(b.categories[0]!.items).toHaveLength(9);
    const opt = (n: string) => b.categories.find((c) => c.name === n)!.optional;
    expect(opt('Early Options')).toBe(true);
    expect(opt('Good Gun Options')).toBe(true);
    expect(opt('2. CORE')).toBe(false);
    expect(b.abilityOrder).toHaveLength(28);
    expect(b.abilityOrder[0]!.kind).toBe('unlock');
    expect(b.abilityOrder[1]!.kind).toBe('upgrade');
    expect(b.updatedAt).toBe(new Date(1795727975 * 1000).toISOString());
  });
  it('drops author fields', () => {
    const id = String((raw as { hero_build: { author_account_id: number } }).hero_build.author_account_id);
    const s = JSON.stringify(normaliseBuild(raw, null));
    expect(s).not.toContain('author');
    expect(s).not.toContain(id);
  });
  it('trims text', () => {
    const r = clone(raw) as { hero_build: { name: string; description: string } };
    r.hero_build.name = 'n'.repeat(200);
    r.hero_build.description = 'd'.repeat(900);
    const b = normaliseBuild(r, null)!;
    expect(b.name).toHaveLength(80);
    expect(b.description).toHaveLength(500);
  });
  it('missing ability_order gives empty order', () => {
    const r = clone(raw) as { hero_build: { details: { ability_order: unknown } } };
    r.hero_build.details.ability_order = null;
    expect(normaliseBuild(r, null)!.abilityOrder).toEqual([]);
  });
  it('malformed build returns null', () => {
    expect(normaliseBuild((buildMalformed as unknown), null)).toBeNull();
    expect(normaliseBuild('x', null)).toBeNull();
  });
});

describe('normaliseBuild clipping', () => {
  it('clips category names to 80 and annotations to 200 so the result passes the schema', () => {
    const r = clone(raw) as { hero_build: { details: { mod_categories: Array<{ name: string; mods: Array<{ annotation: string | null }> }> } } };
    const cat = r.hero_build.details.mod_categories[0]!;
    cat.name = 'n'.repeat(120);
    cat.mods[0]!.annotation = 'a'.repeat(300);
    const b = normaliseBuild(r, null)!;
    expect(b.categories[0]!.name).toHaveLength(80);
    expect(b.categories[0]!.items[0]!.annotation).toHaveLength(200);
    expect(CommunityBuild.safeParse(b).success).toBe(true);
  });
});

describe('topBuildIds', () => {
  it('sorts by matches and caps at 10', () => {
    const top = topBuildIds(statsHero1);
    expect(top).toHaveLength(10);
    expect(top[0]!.id).toBe(256053);
    expect(top[0]!.stats).toEqual({ matches: 249741, wins: 125507 });
    for (let i = 1; i < top.length; i++) expect(top[i - 1]!.stats.matches).toBeGreaterThanOrEqual(top[i]!.stats.matches);
  });
  it('throws on HTML', () => {
    expect(() => topBuildIds('<html>')).toThrow(CommunityDataError);
  });
});

describe('isOptionalCategory', () => {
  it('matches heuristic', () => {
    expect(isOptionalCategory('Situational')).toBe(true);
    expect(isOptionalCategory('Alt picks')).toBe(true);
    expect(isOptionalCategory('If behind')).toBe(true);
    expect(isOptionalCategory('3. Late')).toBe(false);
  });
});
