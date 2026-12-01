/**
 * Item curation batch 5: procs, build-ups, percent-health.
 * Reserved assumption range: A40-A59.
 * Keys must be unique across batches (curation/index.ts throws on a duplicate).
 */
import type { Curation } from '../types.ts';

export const items: Record<string, Curation> = {};
