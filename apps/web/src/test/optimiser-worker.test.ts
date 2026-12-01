import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { OptimiseRequest, OptimiseResult } from '@dbm/optimiser';
import { useOptimiser, type WorkerLike } from '../optimiser/useOptimiser';
import { createHandler, type InMsg, type OutMsg } from '../optimiser/worker';

const req = { heroKey: 'x', souls: 1000, timeLimitMs: 10_000 } as unknown as OptimiseRequest;
const done = (value: number, evaluated = 5): OptimiseResult => ({
  status: 'done', best: { items: [], abilities: [] as never, value, ehp: 1 }, alternatives: [],
  proven: false, gapPct: null, evaluated, elapsedMs: 10, noGreenEhp: 1, conditionsRelied: [],
});

function mock() {
  const sent: InMsg[] = [];
  const w: WorkerLike = { postMessage: (m) => { sent.push(m); }, terminate: vi.fn(), onmessage: null };
  return { w, sent, emit: (m: OutMsg) => act(() => w.onmessage?.({ data: m })) };
}

describe('useOptimiser', () => {
  it('stale result for an old id is ignored', () => {
    const m = mock();
    const { result } = renderHook(() => useOptimiser(() => m.w));
    act(() => result.current.run(req));
    act(() => result.current.run(req));
    m.emit({ type: 'result', id: 1, result: done(1) });
    expect(result.current.state).toBe('running');
    m.emit({ type: 'result', id: 2, result: done(2) });
    expect(result.current.state).toBe('done');
  });
  it('cancel returns to idle', () => {
    const m = mock();
    const { result } = renderHook(() => useOptimiser(() => m.w));
    act(() => result.current.run(req));
    act(() => result.current.cancel());
    expect(result.current.state).toBe('idle');
    expect(m.sent.at(-1)).toEqual({ type: 'cancel', id: 1 });
    m.emit({ type: 'result', id: 1, result: done(1) });
    expect(result.current.state).toBe('idle');
  });
  it('extend adds 30 s up to 120 s total', () => {
    const m = mock();
    const { result } = renderHook(() => useOptimiser(() => m.w));
    act(() => result.current.run(req));
    for (let i = 0; i < 6; i++) act(() => result.current.extend());
    const adds = m.sent.filter((s) => s.type === 'extend').map((s) => (s as { addMs: number }).addMs);
    expect(adds).toEqual([30_000, 30_000, 30_000, 20_000]);
    expect(result.current.totalMs).toBe(120_000);
    expect(result.current.canExtend).toBe(false);
  });
  it('infeasible result surfaces reason', () => {
    const m = mock();
    const { result } = renderHook(() => useOptimiser(() => m.w));
    act(() => result.current.run(req));
    m.emit({ type: 'result', id: 1, result: { status: 'infeasible', reason: 'locks exceed slots' } });
    expect(result.current.state).toBe('done');
    expect(result.current.result).toEqual({ status: 'infeasible', reason: 'locks exceed slots' });
  });
});

describe('worker handler', () => {
  it('runs, then extend re-runs with added ms and keeps the better result', async () => {
    const out: OutMsg[] = [];
    const calls: number[] = [];
    const values = [5, 3];
    const optimise = vi.fn(async (_d: unknown, r: OptimiseRequest) => {
      calls.push(r.timeLimitMs ?? 0);
      return done(values.shift()!);
    });
    const h = createHandler((m) => out.push(m), { load: async () => ({}) as never, optimise });
    h({ type: 'run', id: 1, req });
    await vi.waitFor(() => expect(out.some((o) => o.type === 'result')).toBe(true));
    h({ type: 'extend', id: 1, addMs: 30_000 });
    await vi.waitFor(() => expect(out.filter((o) => o.type === 'result')).toHaveLength(2));
    expect(calls).toEqual([10_000, 30_000]);
    const last = out.at(-1) as Extract<OutMsg, { type: 'result' }>;
    expect(last.result.status === 'done' && last.result.best.value).toBe(5);
    expect(last.result.status === 'done' && last.result.evaluated).toBe(10);
  });
  it('reports adapter errors', async () => {
    const out: OutMsg[] = [];
    const h = createHandler((m) => out.push(m), {
      load: async () => ({}) as never,
      optimise: async () => { throw new Error('optimise not available yet'); },
    });
    h({ type: 'run', id: 1, req });
    await vi.waitFor(() => expect(out[0]).toMatchObject({ type: 'error', id: 1 }));
  });
});
