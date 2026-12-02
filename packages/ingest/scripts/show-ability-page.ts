/**
 * Dev helper: print the cached wiki text that documents one ability, by ability key (no network).
 *
 *   cd packages/ingest && pnpm exec tsx scripts/show-ability-page.ts <ability_key> [--props] [--full]
 *
 * Reads the page and revid from data/ability-pages.json and the text from the ingest cache (written by
 * `pnpm ingest --ability-pages`). On a hero page it prints the `{{AbilitySection}}` block whose `ability_num` is the
 * ability's slot (the notes the wiki adds to the ability card), plus any other line that names the ability;
 * `--full` prints the whole page. `--props` also prints the ability's description, props, upgrades and current damage
 * rows from data/dataset.json (the card values the wiki renders from Data:AbilityData).
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpClient } from '../src/http.ts';
import { getRawPage } from '../src/wiki.ts';
import type { AbilityPageEntry } from '../src/ability-pages.ts';

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoDir = path.resolve(pkgDir, '..', '..');

/** The `{{AbilitySection … ability_num = n … }}` block, matched by brace depth. */
export function abilitySection(text: string, n: number): string | null {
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
  const key = args.find((a) => !a.startsWith('--'));
  if (!key) {
    console.error('usage: tsx scripts/show-ability-page.ts <ability_key> [--props] [--full]');
    process.exit(2);
  }
  const index = JSON.parse(await readFile(path.join(repoDir, 'data', 'ability-pages.json'), 'utf8')) as { pages: AbilityPageEntry[] };
  const entry = index.pages.find((p) => p.key === key);
  if (!entry) {
    console.error(`no page for ability key ${key} in data/ability-pages.json`);
    process.exit(1);
  }
  const http = new HttpClient({ cacheDir: path.join(pkgDir, '.cache'), offline: true });
  const text = await getRawPage(http, entry.page.replaceAll('_', ' '), entry.revid);
  console.log(`=== ${entry.name} (${entry.key}) page=${entry.page} revid=${entry.revid} slot=${entry.abilityNum} via=${entry.via} ===`);
  if (args.includes('--full') || entry.section === null) {
    console.log(text);
  } else {
    console.log(abilitySection(text, entry.abilityNum) ?? `(no AbilitySection with ability_num=${entry.abilityNum})`);
    const other = text.split('\n').filter((l) => l.includes(entry.name) && !l.includes('StreetBrawl') && !l.includes('streetbrawl'));
    if (other.length) console.log(`--- other lines naming ${entry.name} ---\n${other.join('\n')}`);
  }
  if (args.includes('--props')) {
    const ds = JSON.parse(await readFile(path.join(repoDir, 'data', 'dataset.json'), 'utf8')) as {
      abilities: { key: string; description: string; props: Record<string, { value: { base: number; scales: unknown[] }; unit: string; label: string | null; conditional: boolean }>; upgrades: unknown; damage: unknown; modifiers: unknown; modelNotes: unknown }[];
    };
    const a = ds.abilities.find((x) => x.key === key);
    if (!a) return;
    console.log('=== dataset ===');
    console.log(a.description);
    for (const [k, p] of Object.entries(a.props)) {
      console.log(`  ${k} = ${p.value.base} ${p.unit}${p.value.scales.length ? ' ' + JSON.stringify(p.value.scales) : ''}${p.label ? ` "${p.label}"` : ''}${p.conditional ? ' (conditional)' : ''}`);
    }
    console.log('upgrades:', JSON.stringify(a.upgrades));
    console.log('damage:', JSON.stringify(a.damage));
    console.log('modifiers:', JSON.stringify(a.modifiers), 'notes:', a.modelNotes);
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
