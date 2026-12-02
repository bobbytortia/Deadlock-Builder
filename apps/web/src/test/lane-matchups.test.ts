import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserGetter, REQUEST_TIMEOUT_MS } from '../community/source';
import { clearMatchupCache, useMatchups } from '../lane/useMatchups';

const rows = (n: number) => [{ item_id: 10 + n, wins: 300, matches: 500 }, { item_id: 99, wins: 200, matches: 500 }];
afterEach(() => { clearMatchupCache(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const W = { kind: 'days', days: 14 } as const;

describe('useMatchups', () => {
  it('shows ok data and caches it for an hour', async () => {
    const get = vi.fn(async () => rows(1));
    const { result, rerender } = renderHook(({ e }) => useMatchups(1, e, W, get), { initialProps: { e: [2] } });
    expect(result.current.get(2)?.status).toBe('loading');
    await waitFor(() => expect(result.current.get(2)?.status).toBe('ok'));
    expect(result.current.get(2)?.view?.byItem.get(11)?.winPct).toBeCloseTo(60);
    rerender({ e: [3] });
    rerender({ e: [2] });
    await waitFor(() => expect(result.current.get(2)?.status).toBe('ok'));
    expect(get).toHaveBeenCalledTimes(2); // enemy 2 once, enemy 3 once
  });

  const failing: Array<[string, () => Promise<unknown>]> = [
    ['HTTP 500', async () => { throw new Error('HTTP 500'); }],
    ['bad JSON', async () => { throw new SyntaxError('Unexpected token'); }],
    ['not an array', async () => ({ oops: 1 })],
    ['empty array', async () => []],
  ];
  for (const [name, get] of failing) {
    it(`reports error on ${name} without throwing`, async () => {
      const { result } = renderHook(() => useMatchups(1, [2], W, get));
      await waitFor(() => expect(result.current.get(2)?.status).toBe('error'));
      expect(result.current.get(2)?.view).toBeUndefined();
    });
  }

  it('reports error on a timeout', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', (_u: string, init: { signal: AbortSignal }) =>
      new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(init.signal.reason))));
    const { result } = renderHook(() => useMatchups(1, [2], W, browserGetter));
    await act(async () => { await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 10); });
    expect(result.current.get(2)?.status).toBe('error');
  });

  it('a late response for an old enemy does not overwrite the new one (Review Focus 5)', async () => {
    const pending = new Map<string, (v: unknown) => void>();
    const get = vi.fn((url: string) => new Promise((res) => { pending.set(/enemy_hero_ids=(\d+)/.exec(url)![1]!, res); }));
    const { result, rerender } = renderHook(({ e }) => useMatchups(1, e, W, get), { initialProps: { e: [2] } });
    rerender({ e: [3] });
    await waitFor(() => expect(pending.has('3')).toBe(true));
    await act(async () => { pending.get('3')!(rows(3)); });
    await waitFor(() => expect(result.current.get(3)?.status).toBe('ok'));
    await act(async () => { pending.get('2')!([{ item_id: 77, wins: 1, matches: 1000 }]); });
    expect(result.current.has(2)).toBe(false);
    expect(result.current.get(3)?.view?.byItem.has(13)).toBe(true);
    expect(result.current.get(3)?.view?.byItem.has(77)).toBe(false);
  });

  it('aborts the request when the pick changes', async () => {
    const signals: AbortSignal[] = [];
    const get = vi.fn((_u: string, s?: AbortSignal) => { signals.push(s!); return new Promise(() => {}); });
    const { rerender } = renderHook(({ e }) => useMatchups(1, e, W, get), { initialProps: { e: [2] } });
    rerender({ e: [3] });
    expect(signals[0]!.aborted).toBe(true);
    expect(signals[1]!.aborted).toBe(false);
  });
});
