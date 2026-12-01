/**
 * Dev helper: print the cached wiki page text of one item, by item key (no network).
 *
 *   cd packages/ingest && npx tsx scripts/show-item-page.ts <item_key> [--props]
 *
 * Reads the revid from data/item-pages.json and the text from the ingest cache (written by `pnpm ingest --item-pages`).
 * `--props` also prints the item's props and modifiers from data/dataset.json.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpClient } from '../src/http.ts';
import { getRawPage } from '../src/wiki.ts';

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoDir = path.resolve(pkgDir, '..', '..');

interface PageIndex {
  pages: { key: string; name: string; page: string; revid: number }[];
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const key = args.find((a) => !a.startsWith('--'));
  if (!key) {
    console.error('usage: tsx scripts/show-item-page.ts <item_key> [--props]');
    process.exit(2);
  }
  const index = JSON.parse(await readFile(path.join(repoDir, 'data', 'item-pages.json'), 'utf8')) as PageIndex;
  const entry = index.pages.find((p) => p.key === key);
  if (!entry) {
    console.error(`no page for item key ${key} in data/item-pages.json`);
    process.exit(1);
  }
  const http = new HttpClient({ cacheDir: path.join(pkgDir, '.cache'), offline: true });
  const text = await getRawPage(http, entry.name, entry.revid);
  console.log(`=== ${entry.name} (${entry.key}) page=${entry.page} revid=${entry.revid} ===`);
  console.log(text);
  if (args.includes('--props')) {
    const ds = JSON.parse(await readFile(path.join(repoDir, 'data', 'dataset.json'), 'utf8')) as {
      items: { key: string; props: unknown; modifiers: unknown; activation: unknown; slot: unknown; tier: unknown }[];
    };
    const item = ds.items.find((i) => i.key === key);
    console.log('=== dataset ===');
    console.log(JSON.stringify({ slot: item?.slot, tier: item?.tier, activation: item?.activation }, null, 0));
    console.log(JSON.stringify(item?.props, null, 1));
    console.log(JSON.stringify(item?.modifiers, null, 1));
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
