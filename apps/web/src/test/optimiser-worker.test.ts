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

  it('runs, then extend re-runs with the cumulative ms and keeps the better result', async () => {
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
    // U6 follow-up: the re-run gets the whole budget so far (10 s + 30 s), not just the added slice
    expect(calls).toEqual([10_000, 40_000]);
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

describe('Task 6 follow-ups', () => {
  it('extend re-runs with the cumulative budget, seeded with the incumbent', async () => {
    const out: OutMsg[] = [];
    const seen: Array<{ ms: number; incumbent: unknown }> = [];
    const first = done(5);
    const optimise = vi.fn(async (_d: unknown, r: OptimiseRequest, o?: { incumbent?: unknown }) => {
      seen.push({ ms: r.timeLimitMs ?? 0, incumbent: o?.incumbent });
      return seen.length === 1 ? first : done(6);
    });
    const h = createHandler((m) => out.push(m), { load: async () => ({}) as never, optimise });
    h({ type: 'run', id: 1, req });
    await vi.waitFor(() => expect(out.some((o) => o.type === 'result')).toBe(true));
    h({ type: 'extend', id: 1, addMs: 30_000 });
    await vi.waitFor(() => expect(out.filter((o) => o.type === 'result')).toHaveLength(2));
    expect(seen.map((s) => s.ms)).toEqual([10_000, 40_000]);
    expect(seen[0]!.incumbent).toBeUndefined();
    expect(seen[1]!.incumbent).toEqual((first as Extract<OptimiseResult, { status: 'done' | 'partial' }>).best);
  });

  it('extend clamps the cumulative budget at 120 s', async () => {
    const out: OutMsg[] = [];
    const ms: number[] = [];
    const optimise = vi.fn(async (_d: unknown, r: OptimiseRequest) => { ms.push(r.timeLimitMs ?? 0); return done(1); });
    const h = createHandler((m) => out.push(m), { load: async () => ({}) as never, optimise });
    h({ type: 'run', id: 1, req: { ...req, timeLimitMs: 100_000 } });
    await vi.waitFor(() => expect(out.some((o) => o.type === 'result')).toBe(true));
    h({ type: 'extend', id: 1, addMs: 30_000 });
    await vi.waitFor(() => expect(out.filter((o) => o.type === 'result')).toHaveLength(2));
    expect(ms).toEqual([100_000, 120_000]);
    h({ type: 'extend', id: 1, addMs: 30_000 });
    expect(out.at(-1)).toMatchObject({ type: 'error', message: expect.stringMatching(/120 s/) });
  });

  it('progress during an extend counts the earlier runs too', async () => {
    const out: OutMsg[] = [];
    const optimise = vi.fn(async (_d: unknown, _r: OptimiseRequest, o?: { onProgress?(p: { evaluated: number; best: null; phase: 2 }): void }) => {
      o?.onProgress?.({ evaluated: 3, best: null, phase: 2 });
      return done(1, 7);
    });
    const h = createHandler((m) => out.push(m), { load: async () => ({}) as never, optimise });
    h({ type: 'run', id: 1, req });
    await vi.waitFor(() => expect(out.some((o) => o.type === 'result')).toBe(true));
    h({ type: 'extend', id: 1, addMs: 30_000 });
    await vi.waitFor(() => expect(out.filter((o) => o.type === 'result')).toHaveLength(2));
    const progress = out.filter((o): o is Extract<OutMsg, { type: 'progress' }> => o.type === 'progress');
    expect(progress.map((p) => p.evaluated)).toEqual([3, 10]);
    expect(progress[1]!.phase).toBe(2);
    const last = out.filter((o) => o.type === 'result').at(-1) as Extract<OutMsg, { type: 'result' }>;
    expect(last.result.status !== 'infeasible' && last.result.evaluated).toBe(14);
  });

  it('a merged result keeps the tighter of the two gaps', async () => {
    const out: OutMsg[] = [];
    // both bounds are valid, so the earlier, tighter one still holds for the same best
    const rs = [{ ...done(10), gapPct: 8 }, { ...done(10), gapPct: 50 }] as OptimiseResult[];
    const h = createHandler((m) => out.push(m), { load: async () => ({}) as never, optimise: async () => rs.shift()! });
    h({ type: 'run', id: 1, req });
    await vi.waitFor(() => expect(out.some((o) => o.type === 'result')).toBe(true));
    h({ type: 'extend', id: 1, addMs: 30_000 });
    await vi.waitFor(() => expect(out.filter((o) => o.type === 'result')).toHaveLength(2));
    const last = out.at(-1) as Extract<OutMsg, { type: 'result' }>;
    expect(last.result).toMatchObject({ gapPct: 8, proven: false });
  });

  it('posts the buy order and breakdown after each result', async () => {
    const out: OutMsg[] = [];
    const details = vi.fn(() => ({ status: 'ok' as const, order: [], items: [] }));
    const h = createHandler((m) => out.push(m), { load: async () => ({}) as never, optimise: async () => done(2), details });
    h({ type: 'run', id: 1, req });
    await vi.waitFor(() => expect(out.some((o) => o.type === 'details')).toBe(true));
    expect(out.map((o) => o.type)).toEqual(['result', 'details']);
    expect(details).toHaveBeenCalledWith(expect.anything(), req, (done(2) as Extract<OptimiseResult, { status: 'done' | 'partial' }>).best);
  });

  it('a details failure is reported, not thrown', async () => {
    const out: OutMsg[] = [];
    const details = () => { throw new Error('no order'); };
    const h = createHandler((m) => out.push(m), { load: async () => ({}) as never, optimise: async () => done(2), details });
    h({ type: 'run', id: 1, req });
    await vi.waitFor(() => expect(out.some((o) => o.type === 'details')).toBe(true));
    expect(out.at(-1)).toMatchObject({ type: 'details', details: { status: 'error', message: 'no order' } });
  });

  it('after onerror the crashed worker is terminated and the next run gets a new one', () => {
    const made: ReturnType<typeof mock>[] = [];
    const factory = () => { const m = mock(); made.push(m); return m.w; };
    const { result } = renderHook(() => useOptimiser(factory));
    act(() => result.current.run(req));
    act(() => made[0]!.w.onerror?.({}));
    expect(result.current.state).toBe('error');
    expect(made[0]!.w.terminate).toHaveBeenCalled();
    act(() => result.current.run(req));
    expect(made).toHaveLength(2);
    expect(made[1]!.sent[0]).toMatchObject({ type: 'run', id: 2 });
    made[1]!.emit({ type: 'result', id: 2, result: done(3) });
    expect(result.current.state).toBe('done');
  });

  it('the hook keeps details and the request with the result', () => {
    const m = mock();
    const { result } = renderHook(() => useOptimiser(() => m.w));
    act(() => result.current.run(req));
    expect(result.current.request).toMatchObject({ heroKey: 'x' });
    m.emit({ type: 'result', id: 1, result: done(1) });
    expect(result.current.details).toEqual({ status: 'loading' });
    m.emit({ type: 'details', id: 1, details: { status: 'ok', order: [], items: [] } });
    expect(result.current.details).toEqual({ status: 'ok', order: [], items: [] });
  });
});

describe('cancelling Keep proving', () => {
  it('keeps the earlier result and its time limit, with no further extension', () => {
    const made: ReturnType<typeof mock>[] = [];
    const factory = () => { const m = mock(); made.push(m); return m.w; };
    const { result } = renderHook(() => useOptimiser(factory));
    act(() => result.current.run(req));
    made[0]!.emit({ type: 'result', id: 1, result: done(4) });
    act(() => result.current.extend());
    expect(result.current.totalMs).toBe(40_000);
    act(() => result.current.cancel());
    expect(made[0]!.w.terminate).toHaveBeenCalled();
    expect(result.current.state).toBe('done');
    expect(result.current.result).toEqual(done(4));
    expect(result.current.totalMs).toBe(10_000);
    expect(result.current.canExtend).toBe(false);
    // a new run is extendable again
    act(() => result.current.run(req));
    made[1]!.emit({ type: 'result', id: 3, result: done(5) });
    expect(result.current.canExtend).toBe(true);
  });
});

describe('fix round 1', () => {
  it('an extension merges both alternatives lists: deduped by item set, without the best, top 5', async () => {
    const s = (items: string[], value: number) => ({ items, abilities: [] as never, value, ehp: 1 });
    const prev = { ...done(10), best: s(['a'], 10), alternatives: [s(['b'], 9), s(['c'], 7), s(['d'], 5)] } as OptimiseResult;
    const next = { ...done(11), best: s(['e'], 11), alternatives: [s(['c'], 7), s(['f'], 8), s(['g'], 6), s(['e'], 11)] } as OptimiseResult;
    const rs = [prev, next];
    const out: OutMsg[] = [];
    const h = createHandler((m) => out.push(m), { load: async () => ({}) as never, optimise: async () => rs.shift()! });
    h({ type: 'run', id: 1, req });
    await vi.waitFor(() => expect(out.some((o) => o.type === 'result')).toBe(true));
    h({ type: 'extend', id: 1, addMs: 30_000 });
    await vi.waitFor(() => expect(out.filter((o) => o.type === 'result')).toHaveLength(2));
    const last = (out.at(-1) as Extract<OutMsg, { type: 'result' }>).result as Extract<OptimiseResult, { status: 'done' | 'partial' }>;
    expect(last.best.items).toEqual(['e']);
    // the old best (a) joins the alternatives; c is listed once; e (the new best) is dropped; five kept
    expect(last.alternatives.map((a) => a.items[0])).toEqual(['a', 'b', 'f', 'c', 'g']);
  });

  it('a worker crash names the error', () => {
    const m = mock();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useOptimiser(() => m.w));
    act(() => result.current.run(req));
    act(() => m.w.onerror?.({ message: 'Uncaught ReferenceError: $RefreshSig$ is not defined', filename: 'dataset.tsx', lineno: 2 }));
    expect(result.current.error).toMatch(/crashed.*\$RefreshSig\$ is not defined.*dataset\.tsx:2/);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('engine adapter', () => {
  it('calls the real optimiser directly (no feature detection)', async () => {
    const { optimise } = await import('../optimiser/engine');
    const rawDataset = (await import('@data/dataset.json')).default;
    const r = optimise(rawDataset as never, { ...req, heroKey: 'nobody' } as OptimiseRequest);
    expect(r).toEqual({ status: 'infeasible', reason: 'Unknown hero: nobody.' });
  });
});
