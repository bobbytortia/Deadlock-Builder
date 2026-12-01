/**
 * Item curation batch 6: context/headshot bonuses, ramping stacks, toggle buffs.
 * Reserved assumption range: A60-A79.
 * Keys must be unique across batches (curation/index.ts throws on a duplicate).
 */
import type { Curation } from '../types.ts';

export const items: Record<string, Curation> = {};
