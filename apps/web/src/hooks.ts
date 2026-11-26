import { useEffect, useMemo, useState } from 'react';
import type { BuildInputDraft } from '@dbm/schema';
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

/** Engine report for a build, recomputed 50 ms after the last change. */
export function useReport(draft: BuildInputDraft | null): ReportState {
  const { dataset } = useData();
  const settled = useDebounced(draft, 50);
  return useMemo(() => (settled ? runEngine(dataset, settled) : { status: 'pending' }), [dataset, settled]);
}
