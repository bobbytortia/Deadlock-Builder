import type { BuildInputDraft, BuildReport, Dataset } from '@dbm/schema';
import { computeBuild } from '@dbm/engine';

/** Engine approved (2026-11-27). When false the app shows a placeholder instead of numbers. */
export const ENGINE_LIVE = true;

export type ReportState =
  | { status: 'pending' }
  | { status: 'ok'; report: BuildReport }
  | { status: 'error'; message: string };

export function runEngine(dataset: Dataset, draft: BuildInputDraft): ReportState {
  if (!ENGINE_LIVE) return { status: 'pending' };
  try {
    return { status: 'ok', report: computeBuild(dataset, draft) };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}
