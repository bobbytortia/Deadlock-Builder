/** `--item-pages`: fetch the wiki page of every unmodelled item, for curation. Page text stays in .cache only. */
import path from 'node:path';
import { IngestError } from './errors.ts';
import { HttpClient } from './http.ts';
import type { Paths } from './pipeline.ts';
import { readJsonIfExists, toJson, writeAll } from './write.ts';
import { getRawPage, getRevisions } from './wiki.ts';

export const ITEM_PAGES_USAGE = 'Usage: pnpm ingest --item-pages[=key,key]  (no value: every unmodelled item; keys: item keys such as upgrade_toxic_bullets)';

/** Parses `--item-pages` / `--item-pages=key,key`. A bare flag is undefined (the default run); `=` with no key is a usage error. */
export function parseItemPagesArg(arg: string): string[] | undefined {
  if (!arg.includes('=')) return undefined;
  const keys = arg.slice(arg.indexOf('=') + 1).split(',').map((k) => k.trim()).filter(Boolean);
  if (keys.length === 0) throw new IngestError(`--item-pages= needs at least one item key. ${ITEM_PAGES_USAGE}`);
  return keys;
}

export interface ItemPagesResult {
  fetched: number;
  missing: string[];
}

export async function runItemPagesOnly(
  paths: Paths,
  log: (m: string) => void,
  opts: { offline: boolean; force: boolean; keys?: string[] },
  http: HttpClient = new HttpClient({ cacheDir: paths.cacheDir, offline: opts.offline, force: opts.force, log }),
): Promise<ItemPagesResult> {
  const datasetPath = path.join(paths.dataDir, 'dataset.json');
  const ds = await readJsonIfExists(datasetPath);
  const items = (ds as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) throw new IngestError(`item pages need an existing ${datasetPath} with items[]; run a full ingest first`);

  const all = items as { key: string; name: string; modelStatus: string }[];
  const explicit = opts.keys && opts.keys.length > 0 ? opts.keys : null;
  if (explicit) {
    const unknown = explicit.filter((k) => !all.some((i) => i.key === k));
    if (unknown.length) throw new IngestError(`--item-pages: unknown item key(s): ${unknown.join(', ')}`);
  }
  const wanted = all
    .filter((i) => (explicit ? explicit.includes(i.key) : i.modelStatus === 'unmodelled'))
    .map((i) => ({ key: i.key, name: i.name, page: i.name.replaceAll(' ', '_') }));

  const titles = wanted.map((w) => w.page);
  const revs = await getRevisions(http, titles, new Set(titles));
  const pages: { key: string; name: string; page: string; revid: number }[] = [];
  const missing: string[] = [];
  for (const w of wanted) {
    const rev = revs.get(w.page);
    if (!rev) {
      missing.push(w.page);
      log(`item page missing: ${w.page} (${w.key})`);
      continue;
    }
    await getRawPage(http, w.name, rev.revid); // the API reports the normalised (spaced) title
    pages.push({ key: w.key, name: w.name, page: w.page, revid: rev.revid });
  }
  // Always merge into the existing index (new entries replace same-key ones): a default run only covers the unmodelled items
  // and must never shrink the index the curations cite.
  const indexPath = path.join(paths.dataDir, 'item-pages.json');
  const prev = (await readJsonIfExists(indexPath)) as { pages?: typeof pages } | null;
  const fresh = new Set(pages.map((p) => p.key));
  const merged = [...(prev?.pages ?? []).filter((p) => !fresh.has(p.key)), ...pages];
  await writeAll([{ path: indexPath, content: toJson({ fetchedAt: new Date().toISOString(), pages: merged }) }]);
  log(`item pages: ${pages.length} fetched, ${missing.length} missing`);
  return { fetched: pages.length, missing };
}
