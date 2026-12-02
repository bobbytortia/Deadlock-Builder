/**
 * Curation registry. Files are added here once the wiki page of the ability / item has been read and its revid
 * recorded in the file header (spec §6). An empty registry is valid: everything is then auto-classified.
 *
 * Item curation lives in per-batch files (items/batch5.ts .. batch8.ts) so batches can be developed in parallel;
 * they are merged here and a key defined by two batches throws at import. Ability curation lives in abilities/batch1.ts ..
 * batch7.ts, merged by abilities/index.ts the same way.
 */
import { ABILITY_CURATIONS } from './abilities/index.ts';
import { globalConditions } from './global.ts';
import { items as batch5 } from './items/batch5.ts';
import { items as batch6 } from './items/batch6.ts';
import { items as batch7 } from './items/batch7.ts';
import { items as batch8 } from './items/batch8.ts';
import type { Curation, CurationRegistry } from './types.ts';

function mergeBatches(batches: Record<string, Curation>[]): Record<string, Curation> {
  const out: Record<string, Curation> = {};
  batches.forEach((b, i) => {
    for (const [key, cur] of Object.entries(b)) {
      if (key in out) throw new Error(`Item curation key "${key}" is defined by more than one batch (batch${i + 5})`);
      out[key] = cur;
    }
  });
  return out;
}

export const registry: CurationRegistry = {
  abilities: ABILITY_CURATIONS,
  items: mergeBatches([batch5, batch6, batch7, batch8]),
  global: globalConditions,
};

export type { Curation, CurationRegistry } from './types.ts';
