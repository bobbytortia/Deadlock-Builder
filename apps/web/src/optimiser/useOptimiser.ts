import { useCallback, useEffect, useRef, useState } from 'react';
import type { OptimiseRequest, OptimiseResult, Scored } from '@dbm/optimiser';
import type { Details } from './engine';
import type { InMsg, OutMsg } from './worker';

import { DEFAULT_MS, EXTEND_MS, MAX_TOTAL_MS } from './limits';

export type OptimiserState = 'idle' | 'running' | 'done' | 'error';
export interface Progress { evaluated: number; best: Scored | null; phase: 1 | 2 }
export type DetailsState = { status: 'loading' } | Details;
export interface WorkerLike {
  postMessage(m: InMsg): void;
  terminate(): void;
  onmessage: ((e: { data: OutMsg }) => void) | null;
  onerror?: ((e: unknown) => void) | null;
  onmessageerror?: ((e: unknown) => void) | null;
}

const defaultFactory = (): WorkerLike =>
  new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike;

export function useOptimiser(makeWorker: () => WorkerLike = defaultFactory) {
  const [state, setState] = useState<OptimiserState>('idle');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<OptimiseResult | null>(null);
  const [details, setDetails] = useState<DetailsState | null>(null);
  const [request, setRequest] = useState<OptimiseRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [totalMs, setTotalMs] = useState(DEFAULT_MS);
  /** The time limit of the run that produced `result` (it lags `totalMs` while an extension runs). */
  const [resultMs, setResultMs] = useState(DEFAULT_MS);
  const firstMsRef = useRef(DEFAULT_MS);
  /** When the current run or extension started (Date.now()), for the elapsed-time display. */
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const worker = useRef<WorkerLike | null>(null);
  const idRef = useRef(0);
  const totalRef = useRef(DEFAULT_MS);
  const stateRef = useRef({ canExtend: false, extending: false, doneTotal: DEFAULT_MS });
  /** False after an extension was cancelled: its worker (and the run it could extend) is gone. */
  const [extendable, setExtendable] = useState(true);

  /** Kill the worker; the next run makes a fresh one (a CPU-bound optimise can't be interrupted any other way). */
  const drop = useCallback(() => {
    worker.current?.terminate();
    worker.current = null;
  }, []);

  const get = useCallback(() => {
    if (!worker.current) {
      const w = makeWorker();
      w.onmessage = (e) => {
        const m = e.data;
        if (m.id !== idRef.current || worker.current !== w) return; // latest id wins
        if (m.type === 'progress') setProgress({ evaluated: m.evaluated, best: m.best, phase: m.phase });
        else if (m.type === 'result') {
          setResult(m.result);
          setResultMs(totalRef.current);
          setProgress(null);
          setDetails(m.result.status === 'infeasible' ? null : { status: 'loading' });
          setState('done');
        } else if (m.type === 'details') setDetails(m.details);
        else { setError(m.message); setState('error'); }
      };
      // A crashed worker is terminated and forgotten, so the next run starts a new one.
      const fail = (msg: string) => {
        if (worker.current !== w) return;
        drop(); // its late messages are ignored: they no longer come from worker.current
        setError(msg);
        setState('error');
      };
      w.onerror = (e) => {
        // name the error (an ErrorEvent: message, file, line), so a crash is diagnosable
        console.error('Optimiser worker error', e);
        const ev = (e ?? {}) as { message?: unknown; filename?: unknown; lineno?: unknown };
        const where = typeof ev.filename === 'string' && ev.filename ? ` (${ev.filename}${typeof ev.lineno === 'number' ? `:${ev.lineno}` : ''})` : '';
        fail(typeof ev.message === 'string' && ev.message ? `The optimiser worker crashed: ${ev.message}${where}` : 'The optimiser worker crashed.');
      };
      w.onmessageerror = () => fail('The optimiser sent an unreadable message.');
      worker.current = w;
    }
    return worker.current;
  }, [makeWorker, drop]);

  useEffect(() => () => drop(), [drop]);

  const run = useCallback((req: OptimiseRequest) => {
    const id = ++idRef.current;
    totalRef.current = Math.min(req.timeLimitMs ?? DEFAULT_MS, MAX_TOTAL_MS);
    firstMsRef.current = totalRef.current;
    setTotalMs(totalRef.current);
    setProgress(null); setResult(null); setDetails(null); setError(null); setState('running');
    setRequest(req);
    setExtendable(true);
    setStartedAt(Date.now());
    get().postMessage({ type: 'run', id, req: { ...req, timeLimitMs: totalRef.current } });
  }, [get]);

  const cancel = useCallback(() => {
    drop();
    idRef.current++; // drop anything still in flight
    setProgress(null); setError(null); setStartedAt(null);
    if (stateRef.current.extending) {
      // Cancelling "Keep proving" keeps the earlier result. The worker that held the run is gone, so it can't be extended.
      totalRef.current = stateRef.current.doneTotal;
      setTotalMs(totalRef.current);
      setExtendable(false);
      setState('done');
      return;
    }
    setResult(null); setDetails(null); setState('idle');
  }, [drop]);

  const extend = useCallback(() => {
    const s = stateRef.current;
    if (!s.canExtend) return;
    const add = Math.min(EXTEND_MS, MAX_TOTAL_MS - totalRef.current);
    if (add <= 0) return;
    stateRef.current = { ...s, doneTotal: totalRef.current };
    totalRef.current += add;
    setTotalMs(totalRef.current);
    setProgress(null);
    setState('running');
    setStartedAt(Date.now());
    get().postMessage({ type: 'extend', id: idRef.current, addMs: add });
  }, [get]);

  const canExtend =
    extendable && state === 'done' && result !== null && result.status !== 'infeasible' && !result.proven && totalMs < MAX_TOTAL_MS;
  const extending = state === 'running' && result !== null && result.status !== 'infeasible';
  stateRef.current = { canExtend, extending, doneTotal: extending ? stateRef.current.doneTotal : totalMs };

  /** The total "Keep proving" would extend to. */
  const nextTotalMs = Math.min(totalMs + EXTEND_MS, MAX_TOTAL_MS);
  const resultExtended = resultMs > firstMsRef.current;

  return { state, progress, result, details, request, error, totalMs, resultMs, resultExtended, nextTotalMs, startedAt, canExtend, run, cancel, extend };
}
