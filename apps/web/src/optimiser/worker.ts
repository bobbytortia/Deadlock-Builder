/// <reference lib="webworker" />
import type { OptimiseRequest, OptimiseResult, Scored } from '@dbm/optimiser';
import type { Dataset } from '@dbm/schema';
import { loadDataset } from '../data/dataset';
import { optimise as realOptimise, type OptimiseFn } from './engine';

export type InMsg =
  | { type: 'run'; id: number; req: OptimiseRequest }
  | { type: 'cancel'; id: number }
  | { type: 'extend'; id: number; addMs: number };
export type OutMsg =
  | { type: 'progress'; id: number; evaluated: number; best: Scored | null }
  | { type: 'result'; id: number; result: OptimiseResult }
  | { type: 'error'; id: number; message: string };

export const MAX_TOTAL_MS = 120_000;

interface Job {
  req: OptimiseRequest;
  ctrl: AbortController;
  totalMs: number;
  prev: OptimiseResult | null;
}

/**
 * Message handler, separated from the worker globals so it is testable.
 * Extend: the optimiser has no resume API, so extend re-runs the same request with
 * timeLimitMs = the added time (clamped to the remaining 120 s budget) and keeps the
 * better of the previous and new result, summing evaluated/elapsed.
 */
export function createHandler(
  post: (m: OutMsg) => void,
  deps: { load: () => Promise<Dataset>; optimise: OptimiseFn } = { load: loadDataset, optimise: realOptimise },
) {
  const jobs = new Map<number, Job>();
  let ds: Promise<Dataset> | null = null;

  async function exec(id: number, job: Job, ms: number) {
    job.ctrl = new AbortController();
    const ctrl = job.ctrl;
    try {
      ds ??= deps.load();
      const dataset = await ds;
      let r = await deps.optimise(dataset, { ...job.req, timeLimitMs: ms }, {
        signal: ctrl.signal,
        onProgress: (p) => {
          if (!ctrl.signal.aborted) post({ type: 'progress', id, evaluated: p.evaluated, best: p.best });
        },
      });
      const prev = job.prev;
      if (prev && prev.status !== 'infeasible' && r.status !== 'infeasible') {
        const keepPrev = prev.best.value > r.best.value;
        r = {
          ...(keepPrev ? prev : r),
          evaluated: prev.evaluated + r.evaluated,
          elapsedMs: prev.elapsedMs + r.elapsedMs,
          proven: prev.proven || r.proven,
        };
      }
      if (ctrl.signal.aborted) return; // superseded by an extend or cancel
      job.prev = r;
      if (jobs.get(id) === job) post({ type: 'result', id, result: r });
    } catch (e) {
      if (ctrl.signal.aborted) return;
      if (jobs.get(id) === job) post({ type: 'error', id, message: e instanceof Error ? e.message : String(e) });
    }
  }

  return function handle(m: InMsg) {
    if (m.type === 'run') {
      for (const j of jobs.values()) j.ctrl.abort();
      jobs.clear();
      const ms = m.req.timeLimitMs ?? 10_000;
      const job: Job = { req: m.req, ctrl: new AbortController(), totalMs: ms, prev: null };
      jobs.set(m.id, job);
      void exec(m.id, job, ms);
    } else if (m.type === 'cancel') {
      jobs.get(m.id)?.ctrl.abort();
      jobs.delete(m.id);
    } else {
      const job = jobs.get(m.id);
      if (!job) return;
      const add = Math.min(m.addMs, MAX_TOTAL_MS - job.totalMs);
      if (add <= 0) return;
      job.ctrl.abort();
      job.totalMs += add;
      void exec(m.id, job, add);
    }
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const handle = createHandler((m) => self.postMessage(m));
  self.onmessage = (e: MessageEvent<InMsg>) => handle(e.data);
}
