import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { HttpClient } from '../src/http.ts';
import { applyApiImages, mapOwners, resolveApiImages } from '../src/images-api.ts';

const B = 'https://assets-bucket.deadlock-api.com/x';
const ds = () =>
  ({
    heroes: [{ id: 13, key: 'hero_haze', images: { card: null, icon: null } }],
    abilities: [{ key: 'ability_sleep_dagger', image: null }, { key: 'ability_nopic', image: null }],
    items: [
      { key: 'upgrade_chain_lightning', image: null },
      { key: 'upgrade_noshop', image: null },
      { key: 'upgrade_empty', image: null },
      { key: 'upgrade_gone', image: null },
    ],
  }) as unknown as Parameters<typeof mapOwners>[0];
const apiHeroes = [{ id: 13, images: { icon_hero_card_webp: `${B}/haze_card.webp`, icon_hero_card: `${B}/haze_card.png`, icon_image_small: `${B}/haze_sm.png` } }];
const apiItems = [
  { class_name: 'ability_sleep_dagger', image_webp: `${B}/sd.webp`, image: `${B}/sd.png` },
  { class_name: 'ability_nopic' },
  { class_name: 'upgrade_chain_lightning', shop_image: `${B}/tesla_shop.png`, image: `${B}/tesla_mod.png`, image_webp: `${B}/tesla_mod.webp` },
  { class_name: 'upgrade_noshop', image_webp: `${B}/noshop.webp`, image: `${B}/noshop.png` },
  { class_name: 'upgrade_empty', image: '' },
];

describe('mapOwners (spec §7b mapping)', () => {
  const m = Object.fromEntries(mapOwners(ds(), apiHeroes, apiItems).map((o) => [`${o.type}:${o.key}`, o]));
  it('hero card/icon by id with webp-then-png fallback', () => {
    expect(m['hero_card:hero_haze']).toMatchObject({ url: `${B}/haze_card.webp`, localPath: '/img/heroes/hero_haze_card.webp' });
    expect(m['hero_icon:hero_haze']).toMatchObject({ url: `${B}/haze_sm.png`, localPath: '/img/heroes/hero_haze.png' });
  });
  it('ability by class_name, webp preferred', () => {
    expect(m['ability:ability_sleep_dagger']).toMatchObject({ url: `${B}/sd.webp`, localPath: '/img/abilities/ability_sleep_dagger.webp' });
  });
  it('item shop_image is preferred over image', () => {
    expect(m['item:upgrade_chain_lightning']).toMatchObject({ url: `${B}/tesla_shop.png`, localPath: '/img/items/upgrade_chain_lightning.png' });
    expect(m['item:upgrade_noshop']!.url).toBe(`${B}/noshop.webp`); // falls through to image_webp
  });
  it('missing source field or owner gives null and a reason', () => {
    expect(m['ability:ability_nopic']).toMatchObject({ url: null, localPath: null, reason: 'no image field on API ability' });
    expect(m['item:upgrade_empty']!.url).toBeNull();
    expect(m['item:upgrade_gone']!.reason).toBe('item not found in API');
  });
});

describe('resolveApiImages (mocked HTTP)', () => {
  const big = Buffer.alloc(800, 7);
  const setup = async (respond: (u: string) => Response) => {
    const dir = await mkdtemp(path.join(tmpdir(), 'dbm-imgapi-'));
    const fetchImpl = vi.fn(async (u: string) => respond(u));
    const http = new HttpClient({ cacheDir: path.join(dir, 'cache'), fetchImpl: fetchImpl as unknown as typeof fetch, minIntervalMs: 0 });
    return { dir, fetchImpl, http };
  };
  const ok = (ct = 'image/webp', body: Buffer = big) => new Response(body, { status: 200, headers: { 'content-type': ct } });

  it('downloads, records sha256/bytes/contentType, nulls missing, applies paths', async () => {
    const { dir, http } = await setup((u) => ok(u.endsWith('.png') ? 'image/png' : 'image/webp'));
    const d = ds();
    const r = await resolveApiImages(http, d, { apiHeroes, apiItems }, {}, dir, false);
    expect(r.manifest['/img/heroes/hero_haze_card.webp']).toMatchObject({ source: 'deadlock-api', url: `${B}/haze_card.webp`, bytes: 800, contentType: 'image/webp' });
    expect(r.manifest['/img/heroes/hero_haze_card.webp']!.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect((await readFile(path.join(dir, 'img/items/upgrade_chain_lightning.png'))).length).toBe(800);
    expect(r.report.byType.item).toEqual({ downloaded: 2, unchanged: 0, missing: 2 });
    expect(r.report.byType.ability.missing).toBe(1);
    expect(r.report.bytesDownloaded).toBe(800 * 5);
    applyApiImages(d, r.paths);
    expect(d.heroes[0]!.images).toEqual({ card: '/img/heroes/hero_haze_card.webp', icon: '/img/heroes/hero_haze.png' });
    expect(d.abilities[1]!.image).toBeNull();
    expect(d.items[0]!.image).toBe('/img/items/upgrade_chain_lightning.png');
  });

  it('a bad content-type or a tiny body is treated as missing', async () => {
    const { dir, http } = await setup((u) => (u.includes('haze_card') ? ok('image/gif') : u.includes('sd') ? ok('image/webp', Buffer.alloc(100)) : ok('image/png')));
    const d = ds();
    const r = await resolveApiImages(http, d, { apiHeroes, apiItems }, {}, dir, false);
    applyApiImages(d, r.paths);
    expect(d.heroes[0]!.images.card).toBeNull();
    expect(d.abilities[0]!.image).toBeNull();
    expect(r.report.missing.find((m) => m.key === 'hero_haze' && m.type === 'hero_card')?.reason).toMatch(/content-type/);
    expect(r.report.missing.find((m) => m.key === 'ability_sleep_dagger')?.reason).toMatch(/too small/);
    expect(existsSync(path.join(dir, 'img/heroes/hero_haze_card.webp'))).toBe(false);
  });

  it('does not re-download when the URL is unchanged (unless forced)', async () => {
    const { dir, http, fetchImpl } = await setup(() => ok('image/png'));
    const r1 = await resolveApiImages(http, ds(), { apiHeroes, apiItems }, {}, dir, false);
    const n = fetchImpl.mock.calls.length;
    const r2 = await resolveApiImages(http, ds(), { apiHeroes, apiItems }, r1.manifest, dir, false);
    expect(fetchImpl.mock.calls.length).toBe(n);
    expect(r2.report.byType.item.unchanged).toBe(2);
    expect(r2.report.bytesDownloaded).toBe(0);
    const r3 = await resolveApiImages(http, ds(), { apiHeroes, apiItems }, r1.manifest, dir, true);
    expect(fetchImpl.mock.calls.length).toBeGreaterThan(n);
    expect(r3.report.byType.item.downloaded).toBe(2);
    // a changed URL re-downloads just that file
    const changed = apiItems.map((i) => (i.class_name === 'upgrade_noshop' ? { ...i, image_webp: `${B}/noshop2.webp` } : i));
    const before = fetchImpl.mock.calls.length;
    await resolveApiImages(http, ds(), { apiHeroes, apiItems: changed }, r1.manifest, dir, false);
    expect(fetchImpl.mock.calls.length - before).toBe(1);
  });

  it('removes stale files no owner references and lists them', async () => {
    const { dir, http } = await setup(() => ok('image/png'));
    await mkdir(path.join(dir, 'img/items'), { recursive: true });
    await writeFile(path.join(dir, 'img/items/upgrade_removed.png'), 'old');
    await writeFile(path.join(dir, 'img/items/upgrade_chain_lightning.webp'), 'old ext');
    const r = await resolveApiImages(http, ds(), { apiHeroes, apiItems }, {}, dir, false);
    expect(r.report.stale).toEqual(['/img/items/upgrade_chain_lightning.webp', '/img/items/upgrade_removed.png']);
    expect(existsSync(path.join(dir, 'img/items/upgrade_removed.png'))).toBe(false);
    expect(existsSync(path.join(dir, 'img/items/upgrade_chain_lightning.png'))).toBe(true);
  });
});
