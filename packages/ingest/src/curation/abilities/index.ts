/**
 * Ability curations (ability pass, Stage 1). Each batch file is written by one agent in parallel; they are merged here
 * and a key defined by two batches throws at import.
 */
import type { Curation } from '../types.ts';
import { ABILITY_BATCH_1 } from './batch1.ts';
import { ABILITY_BATCH_2 } from './batch2.ts';
import { ABILITY_BATCH_3 } from './batch3.ts';
import { ABILITY_BATCH_4 } from './batch4.ts';
import { ABILITY_BATCH_5 } from './batch5.ts';
import { ABILITY_BATCH_6 } from './batch6.ts';
import { ABILITY_BATCH_7 } from './batch7.ts';

/** The batches in order; index i is batch i + 1. */
export const ABILITY_BATCHES: ReadonlyArray<Record<string, Curation>> = [
  ABILITY_BATCH_1,
  ABILITY_BATCH_2,
  ABILITY_BATCH_3,
  ABILITY_BATCH_4,
  ABILITY_BATCH_5,
  ABILITY_BATCH_6,
  ABILITY_BATCH_7,
];

/** Merge batch records (index i = batch i + 1). Throws naming both batches when a key appears twice. */
export function mergeAbilityBatches(batches: ReadonlyArray<Record<string, Curation>>): Record<string, Curation> {
  const out: Record<string, Curation> = {};
  const from = new Map<string, number>();
  batches.forEach((b, i) => {
    for (const [key, cur] of Object.entries(b)) {
      const prev = from.get(key);
      if (prev !== undefined) {
        throw new Error(`Ability curation key "${key}" is defined by more than one batch (batch${prev + 1} and batch${i + 1})`);
      }
      from.set(key, i);
      out[key] = cur;
    }
  });
  return out;
}

export const ABILITY_CURATIONS: Record<string, Curation> = mergeAbilityBatches(ABILITY_BATCHES);
