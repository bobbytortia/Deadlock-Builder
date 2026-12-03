/**
 * Ability pass Stage 3, Task 1: for every worklist ability, the old cached revision of its wiki page (data/ability-pages.json) against
 * the current one, fetched through the ingest `HttpClient` (one request per 1.2 s, cached by revid under .cache), and whether the
 * ability's own section changed. Prints a table; with `--diff <ability_key>` prints the changed lines of that ability's section.
 *
 *   cd packages/ingest && pnpm exec tsx scripts/stage3-pages.ts [--offline] [--diff <ability_key>]
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpClient } from '../src/http.ts';
import { getRawPage, getRevisions } from '../src/wiki.ts';
import type { AbilityPageEntry } from '../src/ability-pages.ts';
import { WORKLIST_KEYS } from './stage3-worklist-data.ts';

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoDir = path.resolve(pkgDir, '..', '..');

function abilitySection(text: string, n: number): string | null {
  let from = 0;
  for (;;) {
    const start = text.indexOf('{{AbilitySection', from);
    if (start < 0) return null;
    let depth = 0;
    let i = start;
    for (; i < text.length - 1; i++) {
      if (text[i] === '{' && text[i + 1] === '{') { depth++; i++; }
      else if (text[i] === '}' && text[i + 1] === '}') { depth--; i++; if (depth === 0) break; }
    }
    const block = text.slice(start, i + 1);
    const num = /\|\s*ability_num\s*=\s*(\d+)/.exec(block);
    if (num && Number(num[1]) === n) return block;
    from = i + 1;
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const diffKey = args[args.indexOf('--diff') + 1];
  const http = new HttpClient({ cacheDir: path.join(pkgDir, '.cache'), offline: args.includes('--offline'), log: (m) => console.error(m) });
  const index = JSON.parse(await readFile(path.join(repoDir, 'data', 'ability-pages.json'), 'utf8')) as { pages: AbilityPageEntry[] };
  const entries = index.pages.filter((p) => WORKLIST_KEYS.includes(p.key));
  const titles = [...new Set(entries.map((e) => e.page.replaceAll('_', ' ')))];
  const revs = await getRevisions(http, titles);
  const text = new Map<string, string>();
  console.log('| key | page | old revid | current revid | section changed |');
  console.log('|---|---|---|---|---|');
  for (const e of entries) {
    const title = e.page.replaceAll('_', ' ');
    const cur = revs.get(title)!.revid;
    const getText = async (rev: number) => {
      const k = `${title}@${rev}`;
      if (!text.has(k)) text.set(k, await getRawPage(http, title, rev));
      return text.get(k)!;
    };
    const oldT = await getText(e.revid);
    const newT = cur === e.revid ? oldT : await getText(cur);
    const sec = (t: string) => (e.section === null ? t : abilitySection(t, e.abilityNum) ?? '');
    const a = sec(oldT);
    const b = sec(newT);
    console.log(`| ${e.key} | ${e.page} | ${e.revid} | ${cur} | ${a === b ? 'no' : 'YES'} |`);
    if (diffKey === e.key && a !== b) {
      const al = new Set(a.split('\n'));
      const bl = new Set(b.split('\n'));
      for (const l of a.split('\n')) if (!bl.has(l)) console.log(`- ${l}`);
      for (const l of b.split('\n')) if (!al.has(l)) console.log(`+ ${l}`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
