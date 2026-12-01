import type { Dataset } from '@dbm/schema';
import type { OptimiseRequest, OptimiseResult, Scored } from '@dbm/optimiser';

export interface OptimiseOpts {
  onProgress?(p: { evaluated: number; best: Scored | null }): void;
  signal?: AbortSignal;
}
export type OptimiseFn = (
  dataset: Dataset,
  req: OptimiseRequest,
  opts?: OptimiseOpts,
) => Promise<OptimiseResult> | OptimiseResult;

/** Adapter over @dbm/optimiser's optimise(); throws until that export exists (Task 4). */
export async function optimise(
  dataset: Dataset,
  req: OptimiseRequest,
  opts?: OptimiseOpts,
): Promise<OptimiseResult> {
  const mod = (await import('@dbm/optimiser')) as unknown as { optimise?: OptimiseFn };
  if (typeof mod.optimise !== 'function') throw new Error('optimise not available yet');
  return mod.optimise(dataset, req, opts);
}
