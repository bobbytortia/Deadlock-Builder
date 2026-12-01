import type { Dataset } from '@dbm/schema';

/**
 * Loads the dataset as its own chunk. Validated with zod in dev only.
 * Plain TS with no React: the optimiser worker imports this, and a .tsx module there crashes the worker in dev (the React
 * plugin injects `$RefreshSig$`, which a worker doesn't have). src/test/worker-imports.test.ts guards it.
 */
export async function loadDataset(): Promise<Dataset> {
  const mod = await import('@data/dataset.json');
  const raw = mod.default;
  if (import.meta.env.DEV) {
    const { Dataset: DatasetSchema } = await import('@dbm/schema');
    return DatasetSchema.parse(raw);
  }
  return raw as Dataset;
}
