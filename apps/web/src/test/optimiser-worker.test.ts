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
    expect(m.w.terminate).toHaveBeenCalled();
    m.emit({ type: 'result', id: 1, result: done(1) });
    expect(result.current.state).toBe('idle');
  });
  it('extend adds 30 s up to 120 s total', () => {
    const m = mock();
    const { result } = renderHook(() => useOptimiser(() => m.w));
    act(() => result.current.run(req));
    m.emit({ type: 'result', id: 1, result: done(1) });
    for (let i = 0; i < 6; i++) {
      act(() => result.current.extend());
      m.emit({ type: 'result', id: 1, result: done(1) });
    }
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

describe('useOptimiser robustness', () => {
  it('extend after cancel does not get stuck', () => {
    const m = mock();
    const { result } = renderHook(() => useOptimiser(() => m.w));
    act(() => result.current.run(req));
    m.emit({ type: 'result', id: 1, result: done(1) });
    act(() => result.current.cancel());
    act(() => result.current.extend());
    expect(result.current.state).toBe('idle');
    expect(m.sent.filter((s) => s.type === 'extend')).toHaveLength(0);
  });
  it('extend before any run is a no-op', () => {
    const m = mock();
    const { result } = renderHook(() => useOptimiser(() => m.w));
    act(() => result.current.extend());
    expect(result.current.state).toBe('idle');
    expect(m.sent).toHaveLength(0);
  });
  it('extend while running is disabled', () => {
    const m = mock();
    const { result } = renderHook(() => useOptimiser(() => m.w));
    act(() => result.current.run(req));
    expect(result.current.canExtend).toBe(false);
    act(() => result.current.extend());
    expect(m.sent.filter((s) => s.type === 'extend')).toHaveLength(0);
  });
  it('worker onerror and error messages set error state', () => {
    const m = mock();
    const { result } = renderHook(() => useOptimiser(() => m.w));
    act(() => result.current.run(req));
    act(() => m.w.onerror?.({}));
    expect(result.current.state).toBe('error');
    act(() => result.current.run(req));
    m.emit({ type: 'error', id: 2, message: 'boom' });
    expect(result.current.state).toBe('error');
    expect(result.current.error).toBe('boom');
  });
  it('cancel terminates and recreates the worker', () => {
    const made: ReturnType<typeof mock>[] = [];
    const factory = () => { const m = mock(); made.push(m); return m.w; };
    const { result } = renderHook(() => useOptimiser(factory));
    act(() => result.current.run(req));
    act(() => result.current.cancel());
    expect(made[0]!.w.terminate).toHaveBeenCalled();
    act(() => result.current.run(req));
    expect(made).toHaveLength(2);
    expect(made[1]!.sent[0]).toMatchObject({ type: 'run' });
  });
});

describe('worker handler', () => {
  it('answers extend for an unknown id with an error', () => {
    const out: OutMsg[] = [];
    const h = createHandler((m) => out.push(m), { load: async () => ({}) as never, optimise: async () => done(1) });
    h({ type: 'extend', id: 9, addMs: 30_000 });
    expect(out[0]).toMatchObject({ type: 'error', id: 9 });
  });
  it('proven merge clears gapPct and skips re-running', async () => {
    const out: OutMsg[] = [];
    const optimise = vi.fn(async () => ({ ...done(5), proven: true, gapPct: 2 }) as OptimiseResult);
    const h = createHandler((m) => out.push(m), { load: async () => ({}) as never, optimise });
    h({ type: 'run', id: 1, req });
    await vi.waitFor(() => expect(out.some((o) => o.type === 'result')).toBe(true));
    h({ type: 'extend', id: 1, addMs: 30_000 });
    expect(optimise).toHaveBeenCalledTimes(1);
    expect(out.filter((o) => o.type === 'result')).toHaveLength(2);
  });
  it('merged proven result has gapPct null', async () => {
    const out: OutMsg[] = [];
    const rs = [{ ...done(5), gapPct: 3 }, { ...done(4), proven: true, gapPct: 1 }] as OptimiseResult[];
    const h = createHandler((m) => out.push(m), { load: async () => ({}) as never, optimise: async () => rs.shift()! });
    h({ type: 'run', id: 1, req });
    await vi.waitFor(() => expect(out.some((o) => o.type === 'result')).toBe(true));
    h({ type: 'extend', id: 1, addMs: 30_000 });
    await vi.waitFor(() => expect(out.filter((o) => o.type === 'result')).toHaveLength(2));
    const last = out.at(-1) as Extract<OutMsg, { type: 'result' }>;
    expect(last.result).toMatchObject({ proven: true, gapPct: null });
  });
  it('a failed dataset load is retried on the next run', async () => {
    const out: OutMsg[] = [];
    const load = vi.fn<() => Promise<never>>()
      .mockRejectedValueOnce(new Error('load failed'))
      .mockResolvedValue({} as never);
    const h = createHandler((m) => out.push(m), { load, optimise: async () => done(1) });
    h({ type: 'run', id: 1, req });
    await vi.waitFor(() => expect(out[0]).toMatchObject({ type: 'error' }));
    h({ type: 'run', id: 2, req });
    await vi.waitFor(() => expect(out.some((o) => o.type === 'result' && o.id === 2)).toBe(true));
    expect(load).toHaveBeenCalledTimes(2);
  });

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
