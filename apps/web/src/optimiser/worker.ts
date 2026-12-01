/// <reference lib="webworker" />
import type { OptimiseRequest, OptimiseResult, Scored } from '@dbm/optimiser';
import type { Dataset } from '@dbm/schema';
import { loadDataset } from '../data/load';
import { DEFAULT_MS, MAX_TOTAL_MS } from './limits';
import { details as realDetails, optimise as realOptimise, type Details, type DetailsFn, type OptimiseFn } from './engine';

export type InMsg =
  | { type: 'run'; id: number; req: OptimiseRequest }
  | { type: 'cancel'; id: number }
  | { type: 'extend'; id: number; addMs: number };
export type OutMsg =
  | { type: 'progress'; id: number; evaluated: number; best: Scored | null; phase: 1 | 2 }
  | { type: 'result'; id: number; result: OptimiseResult }
  /** The buy order and item breakdown of the result just sent (computed after it, so the result shows first). */
  | { type: 'details'; id: number; details: Details }
  | { type: 'error'; id: number; message: string };

type Found = Extract<OptimiseResult, { status: 'done' | 'partial' }>;

interface Job {
  req: OptimiseRequest;
  ctrl: AbortController;
  /** The proof budget so far: the first run's limit plus every extension, capped at MAX_TOTAL_MS. */
  totalMs: number;
  prev: OptimiseResult | null;
  running: boolean;
  /** Details of the last best build, reused when an extension keeps the same build. */
  details: { key: string; details: Details } | null;
}

/** Progress messages are posted at most this often (a phase change always goes through). */
const PROGRESS_MS = 100;

const itemsKey = (s: Scored) => [...s.items].sort().join(',');
const scoredKey = (s: Scored) => `${itemsKey(s)}|${s.abilities.join(',')}`;
/** As many alternatives as the optimiser returns (spec 5.4). */
const MAX_ALTERNATIVES = 5;

/** An upper bound on the optimum implied by a result: best × (1 + gap), or the best itself when proven. */
function boundOf(r: Found): number {
  if (r.proven) return r.best.value;
  if (r.gapPct === null || !Number.isFinite(r.gapPct)) return Infinity;
  return r.best.value * (1 + r.gapPct / 100);
}

/**
 * Two runs of the same request: keep the better build and sum the work. Both runs' bounds are valid upper bounds on the
 * optimum, so the gap is taken from the tighter one (rounded up to 0.1, like the optimiser's own gap).
 */
export function mergeResults(prev: Found, r: Found): Found {
  const chosen = prev.best.value > r.best.value ? prev : r;
  const proven = prev.proven || r.proven;
  let gapPct: number | null = null;
  if (!proven) {
    const bound = Math.min(boundOf(prev), boundOf(r));
    const b = chosen.best.value;
    if (Number.isFinite(bound) && b > 0) gapPct = Math.max(0, Math.ceil(((bound - b) / b) * 1000 - 1e-9) / 10);
    else gapPct = chosen.gapPct;
  }
  // alternatives from both runs, plus the best that wasn't kept: distinct item sets, the kept best left out, top five
  const seen = new Set([itemsKey(chosen.best)]);
  const alternatives: Scored[] = [];
  const pool = [prev.best, r.best, ...prev.alternatives, ...r.alternatives].sort((a, b) => b.value - a.value);
  for (const s of pool) {
    const k = itemsKey(s);
    if (seen.has(k)) continue;
    seen.add(k);
    alternatives.push(s);
    if (alternatives.length >= MAX_ALTERNATIVES) break;
  }
  return {
    ...chosen,
    alternatives,
    status: proven ? 'done' : r.status,
    evaluated: prev.evaluated + r.evaluated,
    elapsedMs: prev.elapsedMs + r.elapsedMs,
    proven,
    gapPct,
  };
}

/**
 * Message handler, separated from the worker globals so it is testable.
 * Extend: the optimiser can't resume a proof, so extend re-runs the same request with timeLimitMs = the whole budget so
 * far (first limit plus every extension, at most 120 s), seeded with the previous best as the incumbent, and merges the
 * two results. After each result it posts the buy order and breakdown of the best build (`deps.details`; skipped when
 * not given, so tests of the protocol alone need no dataset).
 */
export function createHandler(
  post: (m: OutMsg) => void,
  deps: { load: () => Promise<Dataset>; optimise: OptimiseFn; details?: DetailsFn } = {
    load: loadDataset,
    optimise: realOptimise,
    details: realDetails,
  },
) {
  const jobs = new Map<number, Job>();
  let ds: Promise<Dataset> | null = null;

  async function exec(id: number, job: Job, ms: number) {
    job.ctrl = new AbortController();
    job.running = true;
    const ctrl = job.ctrl;
    const prev = job.prev && job.prev.status !== 'infeasible' ? job.prev : null;
    const base = prev ? prev.evaluated : 0;
    let lastPost = -Infinity;
    let lastPhase = 0;
    try {
      ds ??= deps.load();
      const dataset = await ds;
      let r = await deps.optimise(dataset, { ...job.req, timeLimitMs: ms }, {
        signal: ctrl.signal,
        ...(prev ? { incumbent: prev.best } : {}),
        onProgress: (p) => {
          if (ctrl.signal.aborted) return;
          const now = Date.now();
          if (p.phase === lastPhase && now - lastPost < PROGRESS_MS) return;
          lastPost = now;
          lastPhase = p.phase;
          post({ type: 'progress', id, evaluated: base + p.evaluated, best: p.best, phase: p.phase });
        },
      });
      if (prev && r.status !== 'infeasible') r = mergeResults(prev, r);
      if (ctrl.signal.aborted) return; // superseded by a new run or cancel
      job.running = false;
      job.prev = r;
      if (jobs.get(id) !== job) return;
      post({ type: 'result', id, result: r });
      if (r.status !== 'infeasible' && deps.details) post({ type: 'details', id, details: detailsFor(dataset, job, r.best) });
    } catch (e) {
      if (ctrl.signal.aborted) return;
      job.running = false;
      ds = null; // a failed dataset load must not be cached
      if (jobs.get(id) === job) post({ type: 'error', id, message: e instanceof Error ? e.message : String(e) });
    }
  }

  function detailsFor(dataset: Dataset, job: Job, best: Scored): Details {
    const key = scoredKey(best);
    if (job.details?.key === key) return job.details.details;
    let d: Details;
    try {
      d = deps.details!(dataset, job.req, best);
    } catch (e) {
      d = { status: 'error', message: e instanceof Error ? e.message : String(e) };
    }
    job.details = { key, details: d };
    return d;
  }

  return function handle(m: InMsg) {
    if (m.type === 'run') {
      for (const j of jobs.values()) j.ctrl.abort();
      jobs.clear();
      const ms = Math.min(m.req.timeLimitMs ?? DEFAULT_MS, MAX_TOTAL_MS);
      const job: Job = { req: m.req, ctrl: new AbortController(), totalMs: ms, prev: null, running: false, details: null };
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
      void exec(m.id, job, job.totalMs);
    }
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  const handle = createHandler((m) => self.postMessage(m));
  self.onmessage = (e: MessageEvent<InMsg>) => handle(e.data);
}
