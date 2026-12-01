/// <reference lib="webworker" />
import type { OptimiseRequest, OptimiseResult, Scored } from '@dbm/optimiser';
import type { Dataset } from '@dbm/schema';
import { loadDataset } from '../data/dataset';
import { DEFAULT_MS, MAX_TOTAL_MS } from './limits';
import { optimise as realOptimise, type OptimiseFn } from './engine';

export type InMsg =
  | { type: 'run'; id: number; req: OptimiseRequest }
  | { type: 'cancel'; id: number }
  | { type: 'extend'; id: number; addMs: number };
export type OutMsg =
  | { type: 'progress'; id: number; evaluated: number; best: Scored | null }
  | { type: 'result'; id: number; result: OptimiseResult }
  | { type: 'error'; id: number; message: string };


interface Job {
  req: OptimiseRequest;
  ctrl: AbortController;
  totalMs: number;
  prev: OptimiseResult | null;
  running: boolean;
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
    job.running = true;
    const ctrl = job.ctrl;
    const base = job.prev && job.prev.status !== 'infeasible' ? job.prev.evaluated : 0;
    try {
      ds ??= deps.load();
      const dataset = await ds;
      let r = await deps.optimise(dataset, { ...job.req, timeLimitMs: ms }, {
        signal: ctrl.signal,
        onProgress: (p) => {
          if (!ctrl.signal.aborted) post({ type: 'progress', id, evaluated: base + p.evaluated, best: p.best });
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
          ...(prev.proven || r.proven ? { gapPct: null } : {}),
        };
      }
      if (ctrl.signal.aborted) return; // superseded by a new run or cancel
      job.running = false;
      job.prev = r;
      if (jobs.get(id) === job) post({ type: 'result', id, result: r });
    } catch (e) {
      if (ctrl.signal.aborted) return;
      job.running = false;
      ds = null; // a failed dataset load must not be cached
      if (jobs.get(id) === job) post({ type: 'error', id, message: e instanceof Error ? e.message : String(e) });
    }
  }

  return function handle(m: InMsg) {
    if (m.type === 'run') {
      for (const j of jobs.values()) j.ctrl.abort();
      jobs.clear();
      const ms = Math.min(m.req.timeLimitMs ?? DEFAULT_MS, MAX_TOTAL_MS);
      const job: Job = { req: m.req, ctrl: new AbortController(), totalMs: ms, prev: null, running: false };
      jobs.set(m.id, job);
      void exec(m.id, job, ms);
    } else if (m.type === 'cancel') {
      jobs.get(m.id)?.ctrl.abort();
      jobs.delete(m.id);
    } else {
      const job = jobs.get(m.id);
      const fail = (message: string) => post({ type: 'error', id: m.id, message });
      if (!job) return fail('Nothing to extend: no active optimiser run.');
      if (job.running) return fail('Cannot extend while a run is in progress.');
      if (!job.prev || job.prev.status === 'infeasible') return fail('Nothing to extend: the last run has no result.');
      if (job.prev.proven) return post({ type: 'result', id: m.id, result: job.prev });
      const add = Math.min(m.addMs, MAX_TOTAL_MS - job.totalMs);
      if (add <= 0) return fail('The 120 s proof-time limit has been reached.');
      job.totalMs += add;
      void exec(m.id, job, add);
    }
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const handle = createHandler((m) => self.postMessage(m));
  self.onmessage = (e: MessageEvent<InMsg>) => handle(e.data);
}
