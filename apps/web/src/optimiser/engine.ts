import type { Dataset } from '@dbm/schema';
import { breakdown, buildProblem, buyOrder, optimise as runOptimise, scoringView } from '@dbm/optimiser';
import type { BuyStage, ItemBreakdown, OptimiseRequest, OptimiseResult, Scored } from '@dbm/optimiser';

export interface ProgressInfo {
  evaluated: number;
  best: Scored | null;
  /** 1: the first search; 2: proving (the best so far can be shown). */
  phase: 1 | 2;
}
export interface OptimiseOpts {
  onProgress?(p: ProgressInfo): void;
  signal?: AbortSignal;
  /** The best so far from an earlier run ("Keep proving"): phase 1 is skipped and the proof starts from it. */
  incumbent?: Scored;
}
export type OptimiseFn = (
  dataset: Dataset,
  req: OptimiseRequest,
  opts?: OptimiseOpts,
) => Promise<OptimiseResult> | OptimiseResult;

/** The buy order (spec 6.3) and per-item breakdown (spec 6.5) for a result's best build. */
export type Details =
  | { status: 'ok'; order: BuyStage[]; items: ItemBreakdown[] }
  | { status: 'error'; message: string };
export type DetailsFn = (dataset: Dataset, req: OptimiseRequest, best: Scored) => Details;

/** @dbm/optimiser's optimise(), with the worker's progress shape. Synchronous and CPU-bound: run it in the worker. */
export function optimise(dataset: Dataset, req: OptimiseRequest, opts: OptimiseOpts = {}): OptimiseResult {
  return runOptimise(dataset, req, {
    ...(opts.signal ? { signal: opts.signal } : {}),
    ...(opts.incumbent ? { incumbent: opts.incumbent } : {}),
    onProgress: (evaluated, best, phase) => opts.onProgress?.({ evaluated, best, phase }),
  });
}

export const details: DetailsFn = (source, request, best) => {
  // always-on only: the buy order and breakdown score on the same view the search did
  const { dataset, req } = scoringView(source, request);
  const problem = buildProblem(dataset, req);
  if ('status' in problem) return { status: 'error', message: problem.reason };
  const order = buyOrder(dataset, problem, best);
  if ('status' in order) return { status: 'error', message: order.reason };
  return { status: 'ok', order, items: breakdown(dataset, problem, best, order) };
};
