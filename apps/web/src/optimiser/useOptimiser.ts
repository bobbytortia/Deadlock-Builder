import { useCallback, useEffect, useRef, useState } from 'react';
import type { OptimiseRequest, OptimiseResult, Scored } from '@dbm/optimiser';
import type { InMsg, OutMsg } from './worker';

export const DEFAULT_MS = 10_000;
export const EXTEND_MS = 30_000;
export const MAX_TOTAL_MS = 120_000;

export type OptimiserState = 'idle' | 'running' | 'done' | 'error';
export interface Progress { evaluated: number; best: Scored | null }
export interface WorkerLike {
  postMessage(m: InMsg): void;
  terminate(): void;
  onmessage: ((e: { data: OutMsg }) => void) | null;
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
      worker.current = w;
    }
    return worker.current;
  }, [makeWorker]);

  useEffect(() => () => { worker.current?.terminate(); worker.current = null; }, []);

  const run = useCallback((req: OptimiseRequest) => {
    const id = ++idRef.current;
    totalRef.current = req.timeLimitMs ?? DEFAULT_MS;
    setTotalMs(totalRef.current);
    setProgress(null); setResult(null); setError(null); setState('running');
    get().postMessage({ type: 'run', id, req });
  }, [get]);

  const cancel = useCallback(() => {
    worker.current?.postMessage({ type: 'cancel', id: idRef.current });
    idRef.current++; // drop anything still in flight
    setProgress(null); setResult(null); setError(null); setState('idle');
  }, []);

  const extend = useCallback(() => {
    const add = Math.min(EXTEND_MS, MAX_TOTAL_MS - totalRef.current);
    if (add <= 0) return;
    totalRef.current += add;
    setTotalMs(totalRef.current);
    setState('running');
    get().postMessage({ type: 'extend', id: idRef.current, addMs: add });
  }, [get]);

  return { state, progress, result, error, totalMs, canExtend: totalMs < MAX_TOTAL_MS, run, cancel, extend };
}
