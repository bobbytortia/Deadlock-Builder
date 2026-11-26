#!/usr/bin/env node
/** `pnpm ingest [--offline] [--no-crosscheck] [--no-images] [--force]` */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultPaths, runPipeline, type Options } from './pipeline.ts';

const KNOWN = new Set(['--offline', '--no-crosscheck', '--no-images', '--force']);

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const bad = args.filter((a) => !KNOWN.has(a));
  if (bad.length) {
    console.error(`Unknown flag(s): ${bad.join(' ')}\nUsage: pnpm ingest [--offline] [--no-crosscheck] [--no-images] [--force]`);
    return 1;
  }
  const opts: Options = {
    offline: args.includes('--offline'),
    crosscheck: !args.includes('--no-crosscheck'),
    images: !args.includes('--no-images'),
    force: args.includes('--force'),
  };
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  try {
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
