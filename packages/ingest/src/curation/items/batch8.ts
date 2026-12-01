/**
 * Item curation batch 8: ability bonuses, amps, shred, cooldown/duration, rest.
 * Reserved assumption range: A100-A119.
 * Keys must be unique across batches (curation/index.ts throws on a duplicate).
 */
import type { Curation } from '../types.ts';

export const items: Record<string, Curation> = {};
