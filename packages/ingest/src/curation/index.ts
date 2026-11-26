/**
 * Curation registry. Files are added here once the wiki page of the ability / item has been read and its revid
 * recorded in the file header (spec §6). An empty registry is valid: everything is then auto-classified.
 *
 * Deferred: no ability or item curation files exist yet (they need a live read of each wiki page).
 */
import { globalConditions } from './global.ts';
import type { CurationRegistry } from './types.ts';

export const registry: CurationRegistry = {
  abilities: {},
  items: {},
  global: globalConditions,
};

export type { Curation, CurationRegistry } from './types.ts';
