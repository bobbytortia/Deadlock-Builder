/** Test helpers for item-curation batches: layer curations onto the frozen post-patch snapshot. */
import { readFileSync } from 'node:fs';
import { Dataset } from '@dbm/schema';
import { registry as realRegistry } from '../../src/curation/index.ts';
import type { CurationRegistry } from '../../src/curation/index.ts';

const SNAPSHOT = new URL('../../../../testdata/dataset-2026-11-30.json', import.meta.url);

export function loadSnapshot1130(): Dataset {
  return Dataset.parse(JSON.parse(readFileSync(SNAPSHOT, 'utf8')));
}

/** Deep-clone `snapshot` and apply `registry.items[key]` the way the item normaliser does for curated items. */
export function withCuration(
  snapshot: Dataset,
  keys: string[],
  registry: Pick<CurationRegistry, 'items'> = realRegistry,
): Dataset {
  const out = structuredClone(snapshot);
  for (const key of keys) {
    const cur = registry.items[key];
    if (!cur) throw new Error(`withCuration: no item curation for "${key}"`);
    const item = out.items.find((i) => i.key === key);
    if (!item) throw new Error(`withCuration: item "${key}" not in snapshot`);
    if (item.modelStatus === 'curated') throw new Error(`withCuration: "${key}" is already curated in the snapshot`);
    const c = structuredClone(cur);
    item.modelStatus = c.modelStatus ?? 'curated';
    item.modelNotes = c.modelNotes;
    item.damage = c.damage;
    item.modifiers = [...item.modifiers, ...c.modifiers];
    item.conditions = c.conditions;
  }
  return Dataset.parse(out);
}
