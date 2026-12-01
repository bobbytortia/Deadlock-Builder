import { useEffect, useMemo, useState } from 'react';
import type { BuildInputDraft } from '@dbm/schema';
import { effectiveHp } from '@dbm/engine';
import { useData } from './data/dataset';
import { runEngine } from './engine';
import type { ReportState } from './engine';

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * Engine report for a build, recomputed 50 ms after the last change.
 * Pass a stable draft (memoised on the build): a fresh object every render restarts the debounce forever.
 */
export function useReport(draft: BuildInputDraft | null): ReportState {
  const { dataset } = useData();
  const settled = useDebounced(draft, 50);
  return useMemo(() => (settled ? runEngine(dataset, settled) : { status: 'pending' }), [dataset, settled]);
}

/**
 * Effective health from the engine's `effectiveHp` (default 50/50 bullet/spirit share; ASSUMPTION A122), on the same
 * 50 ms settle as the report. null while there is no build, or when the engine fails.
 */
export function useEhp(draft: BuildInputDraft | null): number | null {
  const { dataset } = useData();
  const settled = useDebounced(draft, 50);
  return useMemo(() => {
    if (!settled) return null;
    try {
      return effectiveHp(dataset, settled).ehp;
    } catch {
      return null;
    }
  }, [dataset, settled]);
}
