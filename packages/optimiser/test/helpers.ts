import { readFileSync } from 'node:fs';
import type { Dataset } from '@dbm/schema';
import type { OptimiseRequest } from '../src/types.ts';

export const DATASET_URL = new URL('../../../data/dataset.json', import.meta.url);
export const loadDataset = (): Dataset => JSON.parse(readFileSync(DATASET_URL, 'utf8')) as Dataset;

export const SETTINGS: OptimiseRequest['settings'] = {
  conditions: {},
  combat: { distanceMeters: 0, headshotRate: 0, groundStaySeconds: 1.5 },
  target: { maxHealth: 2500, currentHealthPct: 100, bulletResistPct: 0, spiritResistPct: 0, meleeResistPct: 0, critReductionPct: 0 },
};

export const req = (o: Partial<OptimiseRequest> = {}): OptimiseRequest => ({
  heroKey: 'hero_inferno',
  souls: 9000,
  measure: { kind: 'weapon' },
  minGreen: 0,
  locks: [],
  excludes: [],
  settings: SETTINGS,
  ...o,
});
