import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpClient } from '../src/http.ts';
import { getRawPage } from '../src/wiki.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'dbm-wiki-raw-'));
});

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } });

const envelope = (title: string, revid: number, content: string) => ({
  batchcomplete: true,
  query: { pages: [{ pageid: 1, ns: 10000, title, revisions: [{ revid, slots: { main: { contentmodel: 'json', content } } }] }] },
});

describe('getRawPage', () => {
  it('fetches the pinned revision through the MediaWiki API, not index.php', async () => {
    const fetchImpl = vi.fn(async () => json(envelope('Data:HeroData.json', 246697, '{"hero_atlas":{}}')));
    const http = new HttpClient({ cacheDir: dir, fetchImpl: fetchImpl as unknown as typeof fetch, minIntervalMs: 0 });
    const text = await getRawPage(http, 'Data:HeroData.json', 246697);
    expect(text).toBe('{"hero_atlas":{}}');
    const url = new URL((fetchImpl.mock.calls as unknown as string[][])[0]![0]!);
    expect(url.pathname).toBe('/api.php');
    expect(url.searchParams.get('revids')).toBe('246697');
    expect(url.searchParams.get('rvprop')).toBe('ids|content');
    expect(url.searchParams.get('rvslots')).toBe('main');
  });

  it('is cached by title and revid', async () => {
    const fetchImpl = vi.fn(async () => json(envelope('Data:HeroData.json', 246697, '{}')));
    const http = new HttpClient({ cacheDir: dir, fetchImpl: fetchImpl as unknown as typeof fetch, minIntervalMs: 0 });
    await getRawPage(http, 'Data:HeroData.json', 246697);
    await getRawPage(http, 'Data:HeroData.json', 246697);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('fails loudly when the API returns a different revision or page', async () => {
    const wrongRev = vi.fn(async () => json(envelope('Data:HeroData.json', 1, '{}')));
    const h1 = new HttpClient({ cacheDir: dir, fetchImpl: wrongRev as unknown as typeof fetch, minIntervalMs: 0 });
    await expect(getRawPage(h1, 'Data:HeroData.json', 246697)).rejects.toThrow(/246697/);

    const dir2 = await mkdtemp(path.join(tmpdir(), 'dbm-wiki-raw-'));
    const wrongPage = vi.fn(async () => json(envelope('Data:ItemData.json', 246697, '{}')));
    const h2 = new HttpClient({ cacheDir: dir2, fetchImpl: wrongPage as unknown as typeof fetch, minIntervalMs: 0 });
    await expect(getRawPage(h2, 'Data:HeroData.json', 246697)).rejects.toThrow(/Data:HeroData\.json/);
  });

  it('fails loudly when the revision has no content (missing or deleted)', async () => {
    const fetchImpl = vi.fn(async () => json({ query: { badrevids: { '246697': { revid: 246697, missing: true } } } }));
    const http = new HttpClient({ cacheDir: dir, fetchImpl: fetchImpl as unknown as typeof fetch, minIntervalMs: 0 });
    await expect(getRawPage(http, 'Data:HeroData.json', 246697)).rejects.toThrow(/246697/);
  });

  it('offline, it still reads pages cached by older ingest versions (index.php raw)', async () => {
    // Seed the legacy cache entry with an online client whose only response is the raw page.
    const legacy = vi.fn(async () => new Response('{"legacy":true}', { status: 200, headers: { 'content-type': 'text/x-wiki' } }));
    const seeder = new HttpClient({ cacheDir: dir, fetchImpl: legacy as unknown as typeof fetch, minIntervalMs: 0 });
    await seeder.text('https://deadlock.wiki/index.php?title=Data%3AHeroData.json&oldid=1&action=raw', {
      cacheKey: 'page:Data:HeroData.json:1',
    });
    const none = vi.fn();
    const offline = new HttpClient({ cacheDir: dir, offline: true, fetchImpl: none as unknown as typeof fetch });
    expect(await getRawPage(offline, 'Data:HeroData.json', 1)).toBe('{"legacy":true}');
    expect(none).not.toHaveBeenCalled();
  });
});
