#!/usr/bin/env node
/** `pnpm ingest [--offline] [--no-crosscheck] [--no-images] [--force] [--images=api|wiki] [--images-only] [--builds-only] [--no-builds] [--item-pages[=key,key]] [--ability-pages]` */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAbilityPagesOnly } from './ability-pages.ts';
import { runBuildsOnly } from './builds.ts';
import { parseItemPagesArg, runItemPagesOnly } from './item-pages.ts';
import { defaultPaths, runImagesOnly, runPipeline, type Options } from './pipeline.ts';

const KNOWN = new Set(['--offline', '--no-crosscheck', '--no-images', '--force', '--images-only', '--builds-only', '--no-builds', '--item-pages', '--ability-pages', '--images=api', '--images=wiki']);

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const bad = args.filter((a) => !KNOWN.has(a) && !a.startsWith('--item-pages='));
  if (bad.length) {
    console.error(`Unknown flag(s): ${bad.join(' ')}\nUsage: pnpm ingest [--offline] [--no-crosscheck] [--no-images] [--force] [--images=api|wiki] [--images-only] [--builds-only] [--no-builds] [--item-pages[=key,key]] [--ability-pages]`);
    return 1;
  }
  const opts: Options = {
    offline: args.includes('--offline'),
    crosscheck: !args.includes('--no-crosscheck'),
    images: !args.includes('--no-images'),
    force: args.includes('--force'),
    builds: !args.includes('--no-builds'),
    imagesSource: args.includes('--images=wiki') ? 'wiki' : 'api',
  };
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  try {
    const itemPagesArg = args.find((a) => a === '--item-pages' || a.startsWith('--item-pages='));
    if (itemPagesArg) {
      const keys = parseItemPagesArg(itemPagesArg); // throws a usage error for an empty `--item-pages=`
      const r = await runItemPagesOnly(defaultPaths(root), (m) => console.log(`[ingest] ${m}`), { force: opts.force, offline: opts.offline, keys });
      console.log(`item pages · fetched ${r.fetched} · missing ${r.missing.length ? r.missing.join(', ') : 'none'}`);
      return 0;
    }
    if (args.includes('--ability-pages')) {
      const r = await runAbilityPagesOnly(defaultPaths(root), (m) => console.log(`[ingest] ${m}`), { force: opts.force, offline: opts.offline });
      console.log(`ability pages · fetched ${r.fetched} · missing ${r.missing.length ? r.missing.join(', ') : 'none'}`);
      return 0;
    }
    if (args.includes('--builds-only')) {
      const r = await runBuildsOnly(defaultPaths(root), (m) => console.log(`[ingest] ${m}`), { force: opts.force, offline: opts.offline });
      console.log(`community builds · heroes ${r.heroes} · builds ${r.builds} · failed ids ${r.failed.length ? r.failed.join(',') : 'none'}`);
      return 0;
    }
    if (args.includes('--images-only')) {
      const r = await runImagesOnly({ force: opts.force, offline: opts.offline }, defaultPaths(root), { log: (m) => console.log(`[ingest] ${m}`) });
      console.log(r.summary);
      console.log(`network requests this run: ${r.networkRequests.length}`);
      const miss = r.report.missing.map((m) => `${m.type}:${m.key} (${m.reason})`);
      if (miss.length) console.log(`missing:\n  ${miss.join('\n  ')}`);
      return 0;
    }
    const r = await runPipeline(opts, defaultPaths(root), { log: (m) => console.log(`[ingest] ${m}`) });
    console.log(r.unchanged ? 'dataset unchanged' : 'dataset written');
    console.log(r.summary);
    console.log(`network requests this run: ${r.networkRequests.length}`);
    return 0;
  } catch (e) {
    const err = e as Error;
    console.error(`\nINGEST FAILED (${err.name}): ${err.message}`);
    return 1;
  }
}

process.exitCode = await main();
