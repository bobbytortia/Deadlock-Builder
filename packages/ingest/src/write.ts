/** Stable JSON writer with change detection (spec §9). */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const toJson = (x: unknown): string => JSON.stringify(x, null, 2) + '\n';

/** Dataset equality ignoring `meta.pulledAt`. */
export function datasetsEqualIgnoringPulledAt(a: unknown, b: unknown): boolean {
  const strip = (d: unknown) => {
    const o = JSON.parse(JSON.stringify(d)) as { meta?: { pulledAt?: string } };
    if (o.meta) delete o.meta.pulledAt;
    return JSON.stringify(o);
  };
  return strip(a) === strip(b);
}

export async function readJsonIfExists(file: string): Promise<unknown | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

export interface OutFile {
  path: string;
  content: string;
}

/** Write every file to `*.tmp` first, then rename them all, so a failure never leaves half-written output. */
export async function writeAll(files: OutFile[]): Promise<void> {
  for (const f of files) {
    await mkdir(path.dirname(f.path), { recursive: true });
    await writeFile(f.path + '.tmp', f.content);
  }
  for (const f of files) await rename(f.path + '.tmp', f.path);
}
