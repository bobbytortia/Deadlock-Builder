/**
 * Dev helper: print one wiki page by title, from the ingest cache, fetching it through the ingest `HttpClient` when it
 * is not cached (polite: one request per 1.2 s, cached by revid under .cache).
 *
 *   cd packages/ingest && pnpm exec tsx scripts/show-wiki-page.ts "<Title>" [--offline] [--grep <regex>] [--context <n>]
 *   cd packages/ingest && pnpm exec tsx scripts/show-wiki-page.ts "<Title>" --revid <n> [--key <k>[,<k>…]]
 *   cd packages/ingest && pnpm exec tsx scripts/show-wiki-page.ts --search "<words>" [--ns <namespace ids, e.g. 828 for Module, 10|828>]
 *
 * Prints `=== <title> revid=<n> ===` then the page text (or, with `--grep`, only matching lines with `--context` lines
 * around them). Follows one `#REDIRECT`. `--revid` reads that exact revision (no revision lookup), e.g. the Data page revid
 * recorded in data/dataset.json meta; `--key` parses a JSON page and prints only those top-level entries. `--search` lists page titles from the wiki's search API.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpClient } from '../src/http.ts';
import { apiUrl, getRawPage, getRevisions } from '../src/wiki.ts';
import { parseRedirect } from '../src/ability-pages.ts';

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const offline = args.includes('--offline');
  const http = new HttpClient({ cacheDir: path.join(pkgDir, '.cache'), offline, log: (m) => console.error(m) });
  const search = flag(args, '--search');
  if (search) {
    const raw = (await http.json(apiUrl({ action: 'query', list: 'search', srsearch: search, srlimit: '30', srnamespace: flag(args, '--ns') ?? '0' }), { maxAgeMs: 7 * 24 * 3600 * 1000 })) as {
      query?: { search?: { title: string; snippet: string }[] };
    };
    for (const r of raw.query?.search ?? []) console.log(`${r.title}\t${r.snippet.replace(/<[^>]+>/g, '')}`);
    return;
  }
  const valued = new Set(['--grep', '--context', '--search', '--revid', '--key', '--ns']);
  const title = args.find((a, i) => !a.startsWith('--') && !valued.has(args[i - 1] ?? ''));
  if (!title) {
    console.error('usage: tsx scripts/show-wiki-page.ts "<Title>" [--offline] [--grep <regex>] [--context <n>] | --search "<words>"');
    process.exit(2);
  }
  let t = title.replaceAll('_', ' ');
  let text = '';
  let revid = 0;
  const pinned = flag(args, '--revid');
  if (pinned) {
    revid = Number(pinned);
    text = await getRawPage(http, t, revid);
    const keys = flag(args, '--key');
    if (keys) {
      const data = JSON.parse(text) as Record<string, unknown>;
      for (const k of keys.split(',')) console.log(`${k} ${JSON.stringify(data[k])}`);
      return;
    }
  }
  for (let hop = 0; hop < 2 && !pinned; hop++) {
    const revs = await getRevisions(http, [t]);
    revid = revs.get(t)!.revid;
    text = await getRawPage(http, t, revid);
    const r = parseRedirect(text);
    if (!r || hop === 1) break;
    console.log(`=== ${t} revid=${revid} redirects to ${r.target}${r.anchor ? '#' + r.anchor : ''} ===`);
    t = r.target.replaceAll('_', ' ');
  }
  console.log(`=== ${t} revid=${revid} ===`);
  const grep = flag(args, '--grep');
  if (!grep) {
    console.log(text);
    return;
  }
  const re = new RegExp(grep, 'i');
  const ctx = Number(flag(args, '--context') ?? '0');
  const lines = text.split('\n');
  const keep = new Set<number>();
  lines.forEach((l, i) => {
    if (re.test(l)) for (let j = Math.max(0, i - ctx); j <= Math.min(lines.length - 1, i + ctx); j++) keep.add(j);
  });
  let prev = -2;
  for (const i of [...keep].sort((a, b) => a - b)) {
    if (i !== prev + 1) console.log('--');
    console.log(`${i + 1}: ${lines[i]}`);
    prev = i;
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
