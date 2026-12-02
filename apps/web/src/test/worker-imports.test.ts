/**
 * Guard: the workers (Best build optimiser, Lane recommender) must not load React code. In dev, @vitejs/plugin-react injects `$RefreshSig$` into every
 * .tsx module, which is undefined in a worker, so a single .tsx import crashes it ("The optimiser worker crashed").
 * Walks the worker's runtime import graph (relative files and the @dbm workspace packages; `import type` is erased).
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const webSrc = resolve(here, '..');
const repo = resolve(webSrc, '../../..');
/** Every worker entry: the Best build optimiser and the Lane recommender. */
const ENTRIES = [resolve(webSrc, 'optimiser/worker.ts'), resolve(webSrc, 'lane/worker.ts')];

const IMPORT_RE = /(?:^|[\n;])\s*(import|export)\s+(type\s+)?(?:[^'"]*?\sfrom\s*)?['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

function resolveFile(base: string): string | null {
  for (const c of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
    if (existsSync(c) && !c.endsWith('/') && /\.(ts|tsx|js|mjs|json)$/.test(c)) return c;
  }
  return null;
}

/** Runtime imports of a module: [specifier, resolved file or null for externals]. */
function importsOf(file: string): Array<{ spec: string; file: string | null }> {
  const text = readFileSync(file, 'utf8');
  const out: Array<{ spec: string; file: string | null }> = [];
  for (const m of text.matchAll(IMPORT_RE)) {
    if (m[2]) continue; // import type / export type
    const spec = (m[3] ?? m[4])!;
    const path = spec.split('?')[0]!;
    if (path.startsWith('.')) out.push({ spec, file: resolveFile(resolve(dirname(file), path)) });
    else if (path.startsWith('@dbm/')) out.push({ spec, file: resolveFile(resolve(repo, 'packages', path.slice(5), 'src/index')) });
    else out.push({ spec, file: null });
  }
  return out;
}

function walk(entry: string): { files: string[]; problems: string[] } {
  const seen = new Set<string>();
  const problems: string[] = [];
  const stack = [entry];
  while (stack.length) {
    const f = stack.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    if (f.endsWith('.tsx')) problems.push(`${relative(repo, f)} is a .tsx module`);
    if (f.endsWith('.json')) continue;
    for (const i of importsOf(f)) {
      if (/^react(-dom)?(\/|$)/.test(i.spec)) problems.push(`${relative(repo, f)} imports ${i.spec}`);
      if (i.file) stack.push(i.file);
      else if (i.spec.startsWith('.')) problems.push(`${relative(repo, f)}: cannot resolve ${i.spec}`);
    }
  }
  return { files: [...seen], problems };
}

describe('worker import graphs', () => {
  it.each(ENTRIES.map((e) => [relative(webSrc, e), e]))('%s has no .tsx module and no react import', (_name, entry) => {
    const { files, problems } = walk(entry);
    expect(files.length).toBeGreaterThan(5); // the walk really reached the optimiser and the engine
    expect(files.some((f) => f.includes('packages/optimiser/src'))).toBe(true);
    expect(files.some((f) => f.includes('packages/engine/src'))).toBe(true);
    expect(problems).toEqual([]);
  });

  it('the walker does catch a .tsx import', () => {
    // dataset.tsx is the React context module: reaching it from the worker would be the dev crash
    const ctx = importsOf(resolve(webSrc, 'components/Builder.tsx'));
    expect(ctx.some((i) => i.file?.endsWith('.tsx'))).toBe(true);
    expect(ctx.some((i) => i.spec === 'react')).toBe(true);
  });
});
