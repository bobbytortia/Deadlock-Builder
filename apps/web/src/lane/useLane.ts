import { useEffect, useRef, useState } from 'react';
import type { LaneRequest, LaneResult } from '@dbm/optimiser';
import type { InMsg, OutMsg } from './worker';

export interface LaneWorkerLike {
  postMessage(m: InMsg): void;
  terminate(): void;
  onmessage: ((e: { data: OutMsg }) => void) | null;
  onerror?: ((e: unknown) => void) | null;
  onmessageerror?: ((e: unknown) => void) | null;
}

const defaultFactory = (): LaneWorkerLike =>
  new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as unknown as LaneWorkerLike;

export interface LaneState {
  status: 'idle' | 'running' | 'done' | 'error';
  result: LaneResult | null;
  message?: string;
}

/** Runs the recommender in a worker whenever `req` changes (keep it memoised); null is idle. The newest request wins. */
export function useLane(req: LaneRequest | null, makeWorker: () => LaneWorkerLike = defaultFactory): LaneState {
  const [state, setState] = useState<LaneState>({ status: 'idle', result: null });
  const worker = useRef<LaneWorkerLike | null>(null);
  const idRef = useRef(0);

  useEffect(() => () => {
    worker.current?.terminate();
    worker.current = null;
  }, []);

  useEffect(() => {
    const id = ++idRef.current;
    if (!req) {
      setState({ status: 'idle', result: null });
      return;
    }
    if (!worker.current) {
      const w = makeWorker();
      const fail = (message: string) => {
        if (worker.current !== w) return;
        w.terminate();
        worker.current = null; // the next request starts a new worker
        setState({ status: 'error', result: null, message });
      };
      w.onmessage = (e) => {
        const m = e.data;
        if (m.id !== idRef.current || worker.current !== w) return; // latest id wins
        setState(m.type === 'result' ? { status: 'done', result: m.result } : { status: 'error', result: null, message: m.message });
      };
      w.onerror = (e) => {
        const msg = (e as { message?: unknown } | null)?.message;
        fail(typeof msg === 'string' && msg ? `The lane worker crashed: ${msg}` : 'The lane worker crashed.');
      };
      w.onmessageerror = () => fail('The lane worker sent an unreadable message.');
      worker.current = w;
    }
    // keep the previous result on screen while the new one runs
    setState((s) => ({ status: 'running', result: s.result }));
    worker.current.postMessage({ type: 'run', id, req });
  }, [req, makeWorker]);

  return state;
}
