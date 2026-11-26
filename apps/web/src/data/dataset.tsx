import { createContext, useContext } from 'react';
import type { Ability, Dataset, Hero, Item } from '@dbm/schema';

export interface DatasetIndex {
  dataset: Dataset;
  heroByKey: Map<string, Hero>;
  heroById: Map<number, Hero>;
  itemByKey: Map<string, Item>;
  itemById: Map<number, Item>;
  abilityByKey: Map<string, Ability>;
}

export function indexDataset(dataset: Dataset): DatasetIndex {
  return {
    dataset,
    heroByKey: new Map(dataset.heroes.map((h) => [h.key, h])),
    heroById: new Map(dataset.heroes.map((h) => [h.id, h])),
    itemByKey: new Map(dataset.items.map((i) => [i.key, i])),
    itemById: new Map(dataset.items.map((i) => [i.id, i])),
    abilityByKey: new Map(dataset.abilities.map((a) => [a.key, a])),
  };
}

const Ctx = createContext<DatasetIndex | null>(null);
export const DatasetProvider = Ctx.Provider;

export function useData(): DatasetIndex {
  const v = useContext(Ctx);
  if (!v) throw new Error('DatasetProvider missing');
  return v;
}

/** Loads the dataset as its own chunk. Validated with zod in dev only. */
export async function loadDataset(): Promise<Dataset> {
  const mod = await import('@data/dataset.json');
  const raw = mod.default;
  if (import.meta.env.DEV) {
    const { Dataset: DatasetSchema } = await import('@dbm/schema');
    return DatasetSchema.parse(raw);
  }
  return raw as Dataset;
}
