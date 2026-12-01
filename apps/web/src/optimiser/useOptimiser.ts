import { useCallback, useEffect, useRef, useState } from 'react';
import type { OptimiseRequest, OptimiseResult, Scored } from '@dbm/optimiser';
import type { InMsg, OutMsg } from './worker';

import { DEFAULT_MS, EXTEND_MS, MAX_TOTAL_MS } from './limits';

export type OptimiserState = 'idle' | 'running' | 'done' | 'error';
export interface Progress { evaluated: number; best: Scored | null }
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
  const [error, setError] = useState<string | null>(null);
  const [totalMs, setTotalMs] = useState(DEFAULT_MS);
  const worker = useRef<WorkerLike | null>(null);
  const idRef = useRef(0);
  const totalRef = useRef(DEFAULT_MS);
  const stateRef = useRef({ canExtend: false });

  const get = useCallback(() => {
    if (!worker.current) {
      const w = makeWorker();
      w.onmessage = (e) => {
        const m = e.data;
        if (m.id !== idRef.current) return; // latest id wins
        if (m.type === 'progress') setProgress({ evaluated: m.evaluated, best: m.best });
        else if (m.type === 'result') { setResult(m.result); setState('done'); }
        else { setError(m.message); setState('error'); }
      };
      const fail = (msg: string) => { setError(msg); setState('error'); };
      w.onerror = () => fail('The optimiser worker crashed.');
      w.onmessageerror = () => fail('The optimiser sent an unreadable message.');
      worker.current = w;
    }
    return worker.current;
  }, [makeWorker]);

  useEffect(() => () => { worker.current?.terminate(); worker.current = null; }, []);

  const run = useCallback((req: OptimiseRequest) => {
    const id = ++idRef.current;
    totalRef.current = Math.min(req.timeLimitMs ?? DEFAULT_MS, MAX_TOTAL_MS);
    setTotalMs(totalRef.current);
    setProgress(null); setResult(null); setError(null); setState('running');
    get().postMessage({ type: 'run', id, req: { ...req, timeLimitMs: totalRef.current } });
  }, [get]);

  const cancel = useCallback(() => {
    // A CPU-bound optimise can't be interrupted, so kill the worker; the next one reloads lazily.
    worker.current?.terminate();
    worker.current = null;
    idRef.current++; // drop anything still in flight
    setProgress(null); setResult(null); setError(null); setState('idle');
  }, []);

  const extend = useCallback(() => {
    const s = stateRef.current;
    if (!s.canExtend) return;
    const add = Math.min(EXTEND_MS, MAX_TOTAL_MS - totalRef.current);
    if (add <= 0) return;
    totalRef.current += add;
    setTotalMs(totalRef.current);
    setState('running');
    get().postMessage({ type: 'extend', id: idRef.current, addMs: add });
  }, [get]);

  const canExtend =
    state === 'done' && result !== null && result.status !== 'infeasible' && totalMs < MAX_TOTAL_MS;
  stateRef.current = { canExtend };

  return { state, progress, result, error, totalMs, canExtend, run, cancel, extend };
}
