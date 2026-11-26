import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { apiNumber, close, compare, isUnitConversion, tolerance } from '../src/crosscheck.ts';
import { newReportSink } from '../src/errors.ts';
import { HttpClient } from '../src/http.ts';
import { applyImages, checkInfo, collectImageRequests, resolveImages } from '../src/images.ts';
import { gameUpdateIso, isMixedBuilds, mechanicsDrift, parseBuild, parsePinnedRevids } from '../src/meta.ts';
import { normaliseAbilities } from '../src/normalise/abilities.ts';
import { normaliseInvestment } from '../src/normalise/investment.ts';
import { buildLang } from '../src/normalise/lang.ts';
import { normaliseLevels } from '../src/normalise/levels.ts';
import { datasetsEqualIgnoringPulledAt, writeAll } from '../src/write.ts';
import { normaliseHeroes } from '../src/normalise/heroes.ts';
import { heroRaw, releases } from './fixtures.ts';

describe('levels and investment', () => {
  it('levels are cumulative', () => {
    const l = normaliseLevels([
      { RequiredSouls: 0, AbilityUnlocks: 1 },
      { RequiredSouls: 200, PowerIncrease: true, AbilityPoints: 1 },
      { RequiredSouls: 500, PowerIncrease: true, AbilityUnlocks: 1 },
      { RequiredSouls: 900, PowerIncrease: true, AbilityPoints: 1 },
    ]);
    expect(l).toEqual([
      { level: 0, souls: 0, boons: 0, abilityUnlocks: 1, abilityPoints: 0 },
      { level: 1, souls: 200, boons: 1, abilityUnlocks: 1, abilityPoints: 1 },
      { level: 2, souls: 500, boons: 2, abilityUnlocks: 2, abilityPoints: 1 },
      { level: 3, souls: 900, boons: 3, abilityUnlocks: 2, abilityPoints: 2 },
    ]);
  });
  it('investment maps threshold and bonus', () => {
    const step = [{ GoldThreshold: 800, Bonus: 9, PercentOnGraph: 7 }];
    expect(normaliseInvestment({ ItemInvestments: { Weapon: step, Spirit: step, Vitality: step } }).weapon).toEqual([{ threshold: 800, bonus: 9 }]);
    expect(() => normaliseInvestment({ ItemInvestments: {} })).toThrow(/ItemInvestmentData/);
  });
});

describe('meta', () => {
  it('parses deadbot builds, game update, mixed builds, pinned revids and drift', async () => {
    expect(parseBuild('Deadbot v1.20.0-6866')).toBe(6866);
    expect(parseBuild('')).toBeNull();
    expect(gameUpdateIso({ latest_update: { month: 'November', day: 4, year: 2026 } })).toBe('2026-11-04');
    const rev = (title: string, revid: number, comment: string) => ({ title, revid, timestamp: '2026-01-01T00:00:00Z', comment });
    const revs = new Map([
      ['Data:HeroData.json', rev('Data:HeroData.json', 1, 'Deadbot v1-6851')],
      ['Data:AbilityData.json', rev('Data:AbilityData.json', 2, 'Deadbot v1-6851')],
      ['Data:AbilityCards.json', rev('Data:AbilityCards.json', 3, 'Deadbot v1-6851')],
      ['Data:ItemData.json', rev('Data:ItemData.json', 4, 'Deadbot v1-6866')],
      ['Data:ItemCards.json', rev('Data:ItemCards.json', 5, 'Deadbot v1-6866')],
      ['Spirit Power', rev('Spirit Power', 500, '')],
    ]);
    expect(isMixedBuilds(revs).mixed).toBe(true);
    const md = '| `spirit_power` | [Spirit Power](https://deadlock.wiki/Spirit_Power) | 244313 | 2026-11-23 |\n| x | y |';
    expect(parsePinnedRevids(md)).toEqual(new Map([['Spirit Power', 244313]]));
    const dir = await mkdtemp(path.join(tmpdir(), 'dbm-meta-'));
    await writeFile(path.join(dir, 'm.md'), md.replace('244313', '400'));
    expect(await mechanicsDrift(path.join(dir, 'm.md'), revs)).toEqual([
      'Spirit Power changed since mechanics.md was pinned (400 → 500): architect must re-read',
    ]);
  });
});

describe('write', () => {
  it('ignores pulledAt in change detection and writes all files atomically', async () => {
    const a = { meta: { pulledAt: 'a', x: 1 }, rows: [1] };
    expect(datasetsEqualIgnoringPulledAt(a, { meta: { pulledAt: 'b', x: 1 }, rows: [1] })).toBe(true);
    expect(datasetsEqualIgnoringPulledAt(a, { meta: { pulledAt: 'b', x: 2 }, rows: [1] })).toBe(false);
    const dir = await mkdtemp(path.join(tmpdir(), 'dbm-write-'));
    await writeAll([{ path: path.join(dir, 'sub/a.json'), content: '1' }, { path: path.join(dir, 'b.json'), content: '2' }]);
    expect(await readFile(path.join(dir, 'sub/a.json'), 'utf8')).toBe('1');
  });
});

describe('abilities', () => {
  const abilityData = (k: string) => ({
    Key: k, Name: k, AbilityCooldown: { Value: 30, Scale: { Value: 1, Type: 'cooldown' } },
    Damage: { Value: 65, Scale: { Value: 2.2, Type: 'spirit' } }, Upgrades: [{ Foo: 1 }, { Foo: 2 }, { Foo: { Value: 1.5, Multiply: true } }],
  });
  const card = (k: string) => ({
    Key: k, Name: k, DescKey: 'd', Info1: { Main: { Props: [{ Key: 'Damage', Name: 'Damage', Value: 65, Type: 'tech_damage' }] }, Alt: [] },
    Upgrades: [{ DescKey: 't1' }, { DescKey: 't2' }, { DescKey: 't3' }], Headers: { AbilityCooldown: { Name: 'Cooldown', Value: 30, Type: 'cooldown' } },
  });
  const setup = (upgrades?: unknown[]) => {
    const { heroes } = normaliseHeroes({ hero_haze: heroRaw(13, 'Haze') }, releases({ id: 13, hero: 'Haze', date: '2024-04-24' }), newReportSink());
    const data: Record<string, unknown> = {};
    const cards: Record<string, unknown> = { hero_haze: { Name: 'Haze' } };
    heroes[0]!.abilityKeys.forEach((k, i) => {
      data[k] = { ...abilityData(k), ...(upgrades ? { Upgrades: upgrades } : {}) };
      (cards.hero_haze as Record<string, unknown>)[String(i + 1)] = card(k);
    });
    return { heroes, data, cards };
  };
  const lang = buildLang({ d: '<b>Desc</b>', t1: 'T one' });

  it('builds 4 abilities with props, 3 tiers (cost 1,2,5), descriptions and auto classification', () => {
    const { heroes, data, cards } = setup();
    const r = newReportSink();
    const { abilities } = normaliseAbilities(data, cards, heroes, lang, {}, r);
    expect(abilities).toHaveLength(4);
    const a = abilities[0]!;
    expect(a).toMatchObject({ slot: 1, isUltimate: false, description: 'Desc', modelStatus: 'auto' });
    expect(abilities[3]!.isUltimate).toBe(true);
    expect(a.upgrades.map((u) => [u.tier, u.cost])).toEqual([[1, 1], [2, 2], [3, 5]]);
    expect(a.upgrades[0]!.description).toBe('T one');
    expect(a.upgrades[2]!.deltas.Foo).toEqual({ op: 'multiply', value: 1.5, scales: [] });
    expect(a.props.AbilityCooldown).toMatchObject({ unit: 'seconds', label: 'Cooldown', cardType: 'cooldown' });
    expect(r.unresolvedDescriptions.some((u) => u.descKey === 't2')).toBe(true);
  });
  it('fewer or more than 3 upgrades fails', () => {
    const { heroes, data, cards } = setup([{}, {}]);
    expect(() => normaliseAbilities(data, cards, heroes, lang, {}, newReportSink())).toThrow(/3 upgrade tiers/);
  });
  it('a missing AbilityData entry fails', () => {
    const { heroes, data, cards } = setup();
    delete data.ability_haze_2;
    expect(() => normaliseAbilities(data, cards, heroes, lang, {}, newReportSink())).toThrow(/ability_haze_2/);
  });
});

describe('images', () => {
  const ds = {
    heroes: [{ name: 'Haze', images: { card: '/img/heroes/hero_haze_card.png', icon: '/img/heroes/hero_haze.png' } }],
    abilities: [{ name: 'Sleep Dagger', image: '/img/abilities/ability_sleep_dagger.png' }],
    items: [{ name: 'Tesla Bullets', image: '/img/items/upgrade_chain_lightning.png' }],
  } as unknown as Parameters<typeof collectImageRequests>[0];

  it('collects expected wiki titles', () => {
    const t = collectImageRequests(ds).map((r) => r.title);
    expect(t).toEqual(expect.arrayContaining(['File:Haze card.png', 'File:Haze.png', 'File:Sleep Dagger.png', 'File:Tesla Bullets.png', 'File:Weapon Icon.png', 'File:Spirit Icon.png', 'File:Vitality Icon.png']));
  });

  it('sanity checks: mime and width', () => {
    const base = { title: 't', url: 'u', sha1: 's', width: 128, height: 128, mime: 'image/png' };
    expect(checkInfo(base)).toBeNull();
    expect(checkInfo({ ...base, mime: 'image/svg+xml' })).toMatch(/mime/);
    expect(checkInfo({ ...base, width: 16 })).toMatch(/small/);
  });

  it('resolves, downloads changed files only, reports missing and collisions (mocked)', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'dbm-img-'));
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    const info = (title: string, sha1: string, mime = 'image/png', width = 128) => ({
      title, imageinfo: [{ url: `https://cdn.deadlock.wiki/${encodeURIComponent(title)}`, sha1, width, height: width, mime }],
    });
    const fetchImpl = vi.fn(async (u: string) => {
      if (u.includes('api.php')) {
        return new Response(JSON.stringify({ query: { pages: [info('File:Haze.png', 'a'), info('File:Sleep Dagger.png', 'b', 'image/svg+xml'), { title: 'File:Tesla Bullets.png', missing: true }, info('File:Haze card.png', 'c')] } }), { headers: { 'content-type': 'application/json' } });
      }
      return new Response(png, { headers: { 'content-type': 'image/png' } });
    });
    const http = new HttpClient({ cacheDir: path.join(dir, 'cache'), fetchImpl: fetchImpl as unknown as typeof fetch, minIntervalMs: 0 });
    const reqs = [...collectImageRequests(ds), { webPath: '/img/heroes/dup.png', title: 'File:Haze.png' }];
    const r = await resolveImages(http, reqs, {}, dir);
    expect(r.report.downloaded).toBe(3); // haze icon, haze dup, haze card
    expect(r.report.missing.map((m) => m.title).sort()).toEqual(expect.arrayContaining(['File:Sleep Dagger.png', 'File:Tesla Bullets.png', 'File:Weapon Icon.png']));
    expect(r.report.collisions).toEqual([{ title: 'File:Haze.png', webPaths: ['/img/heroes/hero_haze.png', '/img/heroes/dup.png'] }]);
    expect(r.manifest['/img/heroes/hero_haze.png']).toMatchObject({ sha1: 'a', width: 128 });
    expect((await readFile(path.join(dir, 'img/heroes/hero_haze.png'))).length).toBe(4);
    // second pass with the manifest: nothing is downloaded again
    const before = fetchImpl.mock.calls.length;
    const r2 = await resolveImages(http, reqs, r.manifest, dir);
    expect(r2.report.downloaded).toBe(0);
    expect(r2.report.unchanged).toBe(3);
    expect(fetchImpl.mock.calls.slice(before).filter((c) => !String(c[0]).includes('api.php'))).toHaveLength(0);
    // paths without a file are nulled
    applyImages(ds, r.available);
    expect(ds.abilities[0]!.image).toBeNull();
    expect(ds.heroes[0]!.images.icon).toBe('/img/heroes/hero_haze.png');
  });
});

describe('crosscheck', () => {
  it('tolerance and unit conversion', () => {
    expect(tolerance(1)).toBe(0.01);
    expect(tolerance(10000)).toBe(20);
    expect(close(5.26, 5.2601)).toBe(true);
    expect(isUnitConversion(19.99, 787)).toBe(true);
    expect(isUnitConversion(19.99, 800)).toBe(false);
    expect(apiNumber('25%')).toBe(25);
    expect(apiNumber('8m')).toBe(8);
    expect(apiNumber('x')).toBeNull();
  });

  const prop = (key: string, base: number, o: Record<string, unknown> = {}) => ({ key, value: { base, scales: [] }, unit: 'flat', label: null, cardType: null, conditional: false, ...o });
  it('flags damage-field mismatches, counts unit conversions, logs others', () => {
    const hero = { id: 1, key: 'hero_x', perBoon: { bulletDamage: 0.143, spiritPower: 0.5, maxHealth: 33 }, base: { maxHealth: 730 }, weapon: { bulletDamage: 5.26, clipSize: 25, reloadTime: 2.35, bulletsPerShot: 1 } };
    const apiHero = { id: 1, items: { weapon_primary: 'w' }, standard_level_up_upgrades: { MODIFIER_VALUE_BASE_BULLET_DAMAGE_FROM_LEVEL: 0.143, MODIFIER_VALUE_TECH_POWER: 0.6, MODIFIER_VALUE_BASE_HEALTH_FROM_LEVEL: 33 }, starting_stats: { max_health: { value: 740 } } };
    const apiW = { class_name: 'w', weapon_info: { bullet_damage: 5.26, clip_size: 25, reload_duration: 2.35, bullets: 1 } };
    const item = { key: 'upgrade_a', cost: 800, props: { Damage: prop('Damage', 33, { cardType: 'tech_damage', value: { base: 33, scales: [{ type: 'spirit', coef: 0.19, multiply: false }] } }), ChainRadius: prop('ChainRadius', 8), Other: prop('Other', 3) } };
    const apiItem = { class_name: 'upgrade_a', cost: 800, properties: { Damage: { value: 33, scale_function: { stat_scale: 0.2 } }, ChainRadius: { value: '315m' }, Other: { value: 4 } } };
    const r = compare({ heroes: [hero], abilities: [], items: [item], apiHeroes: [apiHero], apiItems: [apiW, apiItem] } as unknown as Parameters<typeof compare>[0]);
    expect(r.damageMismatches.map((m) => m.field).sort()).toEqual(['Damage.spiritCoef', 'perBoon.spiritPower']);
    expect(r.otherMismatches.map((m) => m.field).sort()).toEqual(['Other.base', 'base.maxHealth']);
    expect(r.unitConversions).toBe(1);
  });
});
