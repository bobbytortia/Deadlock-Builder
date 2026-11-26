import { existsSync, readFileSync } from 'node:fs';
import type { BuildInputDraft, Dataset } from '@dbm/schema';

const path = new URL('../../../data/dataset.json', import.meta.url);
export const hasDataset = existsSync(path);
export function loadDataset(): Dataset {
  return JSON.parse(readFileSync(path, 'utf8')) as Dataset;
}
export const build = (heroKey: string, o: Partial<BuildInputDraft> = {}): BuildInputDraft => ({
  heroKey,
  boons: 0,
  abilities: [0, 0, 0, 0],
  items: [],
  ...o,
});
export const near = (actual: number, expected: number, rel = 1e-4) =>
  Math.abs(actual - expected) <= Math.abs(expected) * rel + 1e-9;
