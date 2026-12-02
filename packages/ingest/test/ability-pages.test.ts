import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseRedirect, runAbilityPagesOnly } from '../src/ability-pages.ts';
import { HttpClient } from '../src/http.ts';
import { defaultPaths } from '../src/pipeline.ts';

// Scratch space inside the package (removed after each test), not the system temp dir.
const scratch = path.join(path.dirname(fileURLToPath(import.meta.url)), '.scratch-ability-pages');
let root: string;
let n = 0;
beforeEach(async () => {
  root = path.join(scratch, String(n++));
  await mkdir(path.join(root, 'data'), { recursive: true });
  const ab = (key: string, name: string, heroKey: string, modelStatus: string, slot = 1) => ({ key, name, heroKey, modelStatus, slot });
  await writeFile(
    path.join(root, 'data/dataset.json'),
    JSON.stringify({
      heroes: [
        { key: 'hero_a', name: 'Seven' },
        { key: 'hero_b', name: 'Mo & Krill' },
        { key: 'hero_c', name: 'Abrams' },
      ],
      abilities: [
        ab('ab_ball', 'Lightning Ball', 'hero_a', 'unmodelled'),
        ab('ab_cloud', 'Storm Cloud', 'hero_a', 'auto', 4),
        ab('ab_combo', 'Combo', 'hero_b', 'unmodelled'),
        ab('ab_burrow', 'Burrow', 'hero_b', 'unmodelled', 2),
        ab('ab_ghost', 'Ghost Skill', 'hero_b', 'unmodelled'),
        ab('ab_charge', 'Shoulder Charge', 'hero_c', 'no_damage'), // neither unmodelled nor a same-hero auto
        ab('ab_siphon', 'Siphon Life', 'hero_c', 'auto'), // auto, but hero_c has no unmodelled ability
      ],
    }),
  );
});
afterEach(async () => {
  await rm(scratch, { recursive: true, force: true });
});

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8' } });

/** Fake wiki: pages by underscored title → [revid, text]. Revisions query by titles, content query by revids. */
function fakeWiki(known: Record<string, [number, string]>) {
  return vi.fn(async (input: unknown) => {
    const url = new URL(String(input));
    const titles = url.searchParams.get('titles');
    if (titles !== null) {
      return json({
        query: {
          normalized: titles.split('|').map((t) => ({ from: t, to: t.replaceAll('_', ' ') })),
          pages: titles.split('|').map((t) =>
            t in known
              ? { title: t.replaceAll('_', ' '), revisions: [{ revid: known[t]![0], timestamp: '2026-01-01T00:00:00Z', comment: '' }] }
              : { title: t.replaceAll('_', ' '), missing: true },
          ),
        },
      });
    }
    const revid = Number(url.searchParams.get('revids'));
    const title = Object.keys(known).find((t) => known[t]![0] === revid)!;
    return json({ query: { pages: [{ title: title.replaceAll('_', ' '), revisions: [{ revid, slots: { main: { content: known[title]![1] } } }] }] } });
  });
}

const client = (f: ReturnType<typeof fakeWiki>, offline = false) =>
  new HttpClient({ cacheDir: path.join(root, 'cache'), offline, fetchImpl: f as unknown as typeof fetch, minIntervalMs: 0 });

const WIKI: Record<string, [number, string]> = {
  Lightning_Ball: [11, '{{Ability|hero=Seven}} A ball of lightning.'],
  Storm_Cloud: [12, '#REDIRECT [[Seven#Abilities]]'], // anchor is not always the ability name
  Combo: [13, '{{Disambig}} Combo may refer to: [[Mo & Krill]]'],
  Seven: [21, '== Abilities ==\n=== Lightning Ball ===\n=== Storm Cloud ===\n'],
  'Mo_&_Krill': [22, '== Abilities ==\n=== Combo ===\n=== Burrow ===\n'],
};

describe('runAbilityPagesOnly', () => {
  it('indexes unmodelled abilities and same-hero auto abilities, by own page, redirect or hero page', async () => {
    const r = await runAbilityPagesOnly(defaultPaths(root), () => {}, { offline: false, force: false }, client(fakeWiki(WIKI)));
    expect(r.fetched).toBe(4);
    const idx = JSON.parse(await readFile(path.join(root, 'data/ability-pages.json'), 'utf8'));
    expect(typeof idx.fetchedAt).toBe('string');
    expect(idx.pages).toEqual([
      { key: 'ab_ball', name: 'Lightning Ball', heroKey: 'hero_a', page: 'Lightning_Ball', revid: 11, status: 'unmodelled', section: null, abilityNum: 1, via: 'ability_page' },
      { key: 'ab_combo', name: 'Combo', heroKey: 'hero_b', page: 'Mo_&_Krill', revid: 22, status: 'unmodelled', section: 'Combo', abilityNum: 1, via: 'hero_page' },
      { key: 'ab_burrow', name: 'Burrow', heroKey: 'hero_b', page: 'Mo_&_Krill', revid: 22, status: 'unmodelled', section: 'Burrow', abilityNum: 2, via: 'hero_page' },
      { key: 'ab_cloud', name: 'Storm Cloud', heroKey: 'hero_a', page: 'Seven', revid: 21, status: 'auto', section: 'Storm Cloud', abilityNum: 4, via: 'redirect' },
    ]);
  });

  it('a missing page is listed, not fatal', async () => {
    const logs: string[] = [];
    const r = await runAbilityPagesOnly(defaultPaths(root), (m) => logs.push(m), { offline: false, force: false }, client(fakeWiki(WIKI)));
    expect(r.missing).toEqual(['ab_ghost (Ghost Skill)']);
    expect(logs.join('\n')).toMatch(/Ghost Skill/);
  });

  it('offline reads cached pages without network', async () => {
    await runAbilityPagesOnly(defaultPaths(root), () => {}, { offline: false, force: false }, client(fakeWiki(WIKI)));
    const none = vi.fn();
    const off = new HttpClient({ cacheDir: path.join(root, 'cache'), offline: true, fetchImpl: none as unknown as typeof fetch });
    const r = await runAbilityPagesOnly(defaultPaths(root), () => {}, { offline: true, force: false }, off);
    expect(r.fetched).toBe(4);
    expect(none).not.toHaveBeenCalled();
  });

  it('merges into an existing index without dropping other entries', async () => {
    await writeFile(
      path.join(root, 'data/ability-pages.json'),
      JSON.stringify({ fetchedAt: 'old', pages: [{ key: 'ab_old', name: 'Old', heroKey: 'hero_c', page: 'Old', revid: 5, status: 'unmodelled', section: null, abilityNum: 1, via: 'ability_page' }] }),
    );
    await runAbilityPagesOnly(defaultPaths(root), () => {}, { offline: false, force: false }, client(fakeWiki(WIKI)));
    const idx = JSON.parse(await readFile(path.join(root, 'data/ability-pages.json'), 'utf8'));
    expect(idx.pages.map((p: { key: string }) => p.key).sort()).toEqual(['ab_ball', 'ab_burrow', 'ab_cloud', 'ab_combo', 'ab_old']);
  });

  it('parseRedirect reads target and anchor', () => {
    expect(parseRedirect('#REDIRECT [[Seven#Storm Cloud]]')).toEqual({ target: 'Seven', anchor: 'Storm Cloud' });
    expect(parseRedirect('#redirect [[Lightning Ball]]')).toEqual({ target: 'Lightning Ball', anchor: null });
    expect(parseRedirect('text')).toBeNull();
  });
});
