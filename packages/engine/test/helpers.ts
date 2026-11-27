import { existsSync, readFileSync } from 'node:fs';
import type { BuildInputDraft, Dataset } from '@dbm/schema';

/** Frozen copy for hand-checked cases (R1-R10, benchmark). */
export const SNAPSHOT_DATASET = new URL('../../../testdata/dataset-2026-11-26.json', import.meta.url);
/** Live ingest output, for per-hero oracle consistency that must hold on every patch. */
export const LIVE_DATASET = new URL('../../../data/dataset.json', import.meta.url);
export const hasDataset = existsSync(LIVE_DATASET);
export const hasSnapshot = existsSync(SNAPSHOT_DATASET);
export function loadDataset(path: URL = LIVE_DATASET): Dataset {
  return JSON.parse(readFileSync(path, 'utf8')) as Dataset;
}
export const loadSnapshot = (): Dataset => loadDataset(SNAPSHOT_DATASET);
export const build = (heroKey: string, o: Partial<BuildInputDraft> = {}): BuildInputDraft => ({
  heroKey,
  boons: 0,
  abilities: [0, 0, 0, 0],
  items: [],
  ...o,
});
export const near = (actual: number, expected: number, rel = 1e-4) =>
  Math.abs(actual - expected) <= Math.abs(expected) * rel + 1e-9;
