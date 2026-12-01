import { useEffect, useRef, useState } from 'react';

/**
 * The change in `value` since the previous value, held for `ms` and then cleared to null.
 * Changes smaller than `epsilon` are ignored; a value appearing from null/undefined is not a change.
 */
export function useTransientDelta(value: number | null | undefined, ms = 2000, epsilon = 0.05): number | null {
  const prev = useRef(value);
  const [shown, setShown] = useState<{ delta: number; n: number } | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = value;
    if (before === null || before === undefined || value === null || value === undefined) return;
    const d = value - before;
    if (!Number.isFinite(d) || Math.abs(d) < epsilon) return;
    setShown((s) => ({ delta: d, n: (s?.n ?? 0) + 1 }));
  }, [value, epsilon]);
  // Each new delta restarts the clock.
  const n = shown?.n;
  useEffect(() => {
    if (n === undefined) return;
    const t = setTimeout(() => setShown(null), ms);
    return () => clearTimeout(t);
  }, [n, ms]);
  return shown ? shown.delta : null;
}
