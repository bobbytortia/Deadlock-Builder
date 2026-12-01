import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpClient } from '../src/http.ts';
import { parseItemPagesArg, runItemPagesOnly } from '../src/item-pages.ts';
import { defaultPaths } from '../src/pipeline.ts';

let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'dbm-item-pages-'));
  await mkdir(path.join(root, 'data'), { recursive: true });
  const item = (key: string, name: string, modelStatus: string) => ({ key, name, modelStatus });
  await writeFile(
    path.join(root, 'data/dataset.json'),
    JSON.stringify({
      items: [
        item('upgrade_a', 'Close Quarters', 'unmodelled'),
        item('upgrade_b', 'Basic Magazine', 'curated'),
        item('upgrade_c', 'Ghost Item', 'unmodelled'),
      ],
    }),
  );
});

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } });

/** Fake wiki: revisions query by titles, content query by revids. */
function fakeWiki(known: Record<string, number>) {
  return vi.fn(async (input: unknown) => {
    const url = new URL(String(input));
    const titles = url.searchParams.get('titles');
    if (titles !== null) {
      return json({
        query: {
          normalized: titles.split('|').map((t) => ({ from: t, to: t.replaceAll('_', ' ') })),
          pages: titles.split('|').map((t) =>
            t in known
              ? { title: t.replaceAll('_', ' '), revisions: [{ revid: known[t], timestamp: '2026-01-01T00:00:00Z', comment: '' }] }
              : { title: t.replaceAll('_', ' '), missing: true },
          ),
        },
      });
    }
    const revid = Number(url.searchParams.get('revids'));
    const title = Object.keys(known).find((t) => known[t] === revid)!;
    return json({ query: { pages: [{ title: title.replaceAll('_', ' '), revisions: [{ revid, slots: { main: { content: `text of ${title}` } } }] }] } });
  });
}

const client = (f: ReturnType<typeof fakeWiki>, offline = false) =>
  new HttpClient({ cacheDir: path.join(root, 'cache'), offline, fetchImpl: f as unknown as typeof fetch, minIntervalMs: 0 });

describe('runItemPagesOnly', () => {
  it('writes the index for unmodelled items only', async () => {
    const f = fakeWiki({ Close_Quarters: 11, Ghost_Item: 12 });
    const r = await runItemPagesOnly(defaultPaths(root), () => {}, { offline: false, force: false }, client(f));
    expect(r.fetched).toBe(2);
    const idx = JSON.parse(await readFile(path.join(root, 'data/item-pages.json'), 'utf8'));
    expect(typeof idx.fetchedAt).toBe('string');
    expect(idx.pages).toEqual([
      { key: 'upgrade_a', name: 'Close Quarters', page: 'Close_Quarters', revid: 11 },
      { key: 'upgrade_c', name: 'Ghost Item', page: 'Ghost_Item', revid: 12 },
    ]);
  });

  it('a missing page is listed, not fatal', async () => {
    const f = fakeWiki({ Close_Quarters: 11 });
    const logs: string[] = [];
    const r = await runItemPagesOnly(defaultPaths(root), (m) => logs.push(m), { offline: false, force: false }, client(f));
    expect(r).toEqual({ fetched: 1, missing: ['Ghost_Item'] });
    expect(logs.join('\n')).toMatch(/Ghost_Item/);
    const idx = JSON.parse(await readFile(path.join(root, 'data/item-pages.json'), 'utf8'));
    expect(idx.pages.map((p: { key: string }) => p.key)).toEqual(['upgrade_a']);
  });

  it('offline reads cached pages without network', async () => {
    const f = fakeWiki({ Close_Quarters: 11, Ghost_Item: 12 });
    await runItemPagesOnly(defaultPaths(root), () => {}, { offline: false, force: false }, client(f));
    const none = vi.fn();
    const off = new HttpClient({ cacheDir: path.join(root, 'cache'), offline: true, fetchImpl: none as unknown as typeof fetch });
    const r = await runItemPagesOnly(defaultPaths(root), () => {}, { offline: true, force: false }, off);
    expect(r.fetched).toBe(2);
    expect(none).not.toHaveBeenCalled();
  });

  it('explicit keys are fetched and merged', async () => {
    const f = fakeWiki({ Close_Quarters: 11, Ghost_Item: 12, Basic_Magazine: 13 });
    await runItemPagesOnly(defaultPaths(root), () => {}, { offline: false, force: false }, client(f));
    // upgrade_b is 'curated': only an explicit key fetches it, and the existing two entries survive
    const r = await runItemPagesOnly(defaultPaths(root), () => {}, { offline: false, force: false, keys: ['upgrade_b'] }, client(f));
    expect(r).toEqual({ fetched: 1, missing: [] });
    const idx = JSON.parse(await readFile(path.join(root, 'data/item-pages.json'), 'utf8'));
    expect(idx.pages.map((p: { key: string }) => p.key).sort()).toEqual(['upgrade_a', 'upgrade_b', 'upgrade_c']);
    expect(idx.pages.find((p: { key: string }) => p.key === 'upgrade_b').revid).toBe(13);
  });

  it('the default run merges into the index too: entries for other items are never dropped', async () => {
    const f = fakeWiki({ Close_Quarters: 11, Ghost_Item: 12 });
    await writeFile(
      path.join(root, 'data/item-pages.json'),
      JSON.stringify({ fetchedAt: 'old', pages: [
        { key: 'upgrade_old', name: 'Old Item', page: 'Old_Item', revid: 5 },
        { key: 'upgrade_a', name: 'Close Quarters', page: 'Close_Quarters', revid: 1 },
      ] }),
    );
    await runItemPagesOnly(defaultPaths(root), () => {}, { offline: false, force: false }, client(f));
    // an empty explicit list is the default run, not a reason to rewrite the index
    await runItemPagesOnly(defaultPaths(root), () => {}, { offline: false, force: false, keys: [] }, client(f));
    const idx = JSON.parse(await readFile(path.join(root, 'data/item-pages.json'), 'utf8'));
    expect(idx.pages.map((p: { key: string }) => p.key).sort()).toEqual(['upgrade_a', 'upgrade_c', 'upgrade_old']);
    expect(idx.pages.find((p: { key: string }) => p.key === 'upgrade_a').revid).toBe(11); // refreshed
    expect(idx.pages.find((p: { key: string }) => p.key === 'upgrade_old').revid).toBe(5); // kept
  });

  it('parseItemPagesArg: bare flag = default run, keys are split, an empty "=" errors with a usage message', () => {
    expect(parseItemPagesArg('--item-pages')).toBeUndefined();
    expect(parseItemPagesArg('--item-pages=upgrade_a,upgrade_b')).toEqual(['upgrade_a', 'upgrade_b']);
    expect(() => parseItemPagesArg('--item-pages=')).toThrow(/usage: .*--item-pages\[=key,key\]/i);
    expect(() => parseItemPagesArg('--item-pages=,')).toThrow(/usage/i);
  });

  it('an unknown explicit key fails', async () => {
    const f = fakeWiki({});
    await expect(
      runItemPagesOnly(defaultPaths(root), () => {}, { offline: false, force: false, keys: ['nope'] }, client(f)),
    ).rejects.toThrow(/unknown item key/);
  });
});
