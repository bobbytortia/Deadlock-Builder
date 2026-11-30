/** `--item-pages`: fetch the wiki page of every unmodelled item, for curation. Page text stays in .cache only. */
import path from 'node:path';
import { IngestError } from './errors.ts';
import { HttpClient } from './http.ts';
import type { Paths } from './pipeline.ts';
import { readJsonIfExists, toJson, writeAll } from './write.ts';
import { getRawPage, getRevisions } from './wiki.ts';

export interface ItemPagesResult {
  fetched: number;
  missing: string[];
}

export async function runItemPagesOnly(
  paths: Paths,
  log: (m: string) => void,
  opts: { offline: boolean; force: boolean },
  http: HttpClient = new HttpClient({ cacheDir: paths.cacheDir, offline: opts.offline, force: opts.force, log }),
): Promise<ItemPagesResult> {
  const datasetPath = path.join(paths.dataDir, 'dataset.json');
  const ds = await readJsonIfExists(datasetPath);
  const items = (ds as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) throw new IngestError(`item pages need an existing ${datasetPath} with items[]; run a full ingest first`);

  const wanted = (items as { key: string; name: string; modelStatus: string }[])
    .filter((i) => i.modelStatus === 'unmodelled')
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
  await writeAll([
    { path: path.join(paths.dataDir, 'item-pages.json'), content: toJson({ fetchedAt: new Date().toISOString(), pages }) },
  ]);
  log(`item pages: ${pages.length} fetched, ${missing.length} missing`);
  return { fetched: pages.length, missing };
}
