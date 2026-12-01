/**
 * Item curation batch 7: damaging actives.
 * Reserved assumption range: A80-A99.
 * Keys must be unique across batches (curation/index.ts throws on a duplicate).
 */
import type { Curation } from '../types.ts';

export const items: Record<string, Curation> = {};
