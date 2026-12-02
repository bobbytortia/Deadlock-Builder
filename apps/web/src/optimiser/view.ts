/** Display helpers for the Best build tab. No damage maths: every number comes from the optimiser or the engine. */
import { levelAtSouls } from '@dbm/builds';
import { computeBuild } from '@dbm/engine';
import { scoringView } from '@dbm/optimiser';
import type { OptimiseRequest, OptimiseResult, Scored } from '@dbm/optimiser';
import type { BuildInputDraft, Dataset } from '@dbm/schema';
import { reportAssumptions, reportIsApprox } from '../components/Results';
import { fmt } from '../format';
import { emptyBuild, type BuildState } from '../state/build';
import type { RunSettings } from './settings';

export type Found = Extract<OptimiseResult, { status: 'done' | 'partial' }>;

/** ASSUMPTION ids behind the optimiser's own figures (docs/assumptions.md). */
export const FIGHT_ASSUMPTION = 'A121';
export const EHP_ASSUMPTION = 'A122';
export const BUY_ORDER_ASSUMPTION = 'A123';

/** Boons for a soul budget: the same levels row the optimiser uses (packages/optimiser buildProblem, M10). */
export const boonsAt = (dataset: Dataset, souls: number): number => levelAtSouls(dataset.levels, souls).boons;

/**
 * The engine input the optimiser scored a build with, at `souls` (the request's own by default). With always-on only these
 * are the view's conditions (scoringView), so pair it with `measureApprox`, which scores on the view's dataset.
 */
export function draftFor(dataset: Dataset, req: OptimiseRequest, s: Pick<Scored, 'items' | 'abilities'>, souls = req.souls): BuildInputDraft {
  const set = scoringView(dataset, req).req.settings;
  return {
    heroKey: req.heroKey,
    boons: boonsAt(dataset, souls),
    abilities: s.abilities,
    items: s.items,
    conditions: set.conditions,
    combat: set.combat,
    target: set.target,
  };
}

/** Calculator state for a build the optimiser scored, under the settings the search ran with. */
export function stateFor(dataset: Dataset, req: OptimiseRequest, ran: RunSettings, s: Pick<Scored, 'items' | 'abilities'>, souls = req.souls): BuildState {
  return {
    ...emptyBuild(),
    heroKey: req.heroKey,
    boons: boonsAt(dataset, souls),
    abilities: [...s.abilities] as BuildState['abilities'],
    items: [...s.items],
    conditions: { ...ran.conditions },
    combat: { ...ran.combat },
    target: { ...ran.target },
  };
}

export interface Approx {
  approximate: boolean;
  assumptions: string[];
}

/**
 * Whether a scored build's measure is approximate, and why: the engine report's own flags (as the Build tab shows them),
 * plus the ideal-rotation assumption for the fight measure.
 */
export function measureApprox(dataset: Dataset, req: OptimiseRequest, draft: BuildInputDraft): Approx {
  const fight = req.measure.kind === 'fight';
  try {
    const report = computeBuild(scoringView(dataset, req).dataset, draft);
    const ids = reportAssumptions(report);
    return { approximate: fight || reportIsApprox(report), assumptions: fight ? [FIGHT_ASSUMPTION, ...ids.filter((i) => i !== FIGHT_ASSUMPTION)] : ids };
  } catch {
    return { approximate: true, assumptions: fight ? [FIGHT_ASSUMPTION] : [] };
  }
}

export interface Label {
  proven: boolean;
  title: string;
  /** "for these settings", or "within X% of the best possible" (only below 10%). */
  detail: string | null;
  /** Set when the search stopped at its time limit. */
  cutShort: string | null;
}

/** Below this gap the result may say how close it is (controller ruling: honest labels). */
export const GAP_SHOWN_BELOW = 10;

/**
 * Honest result labels: "Proven best" only when the optimiser proved it; otherwise "Best found · not proven", with the gap
 * only when it is known and under 10%. Local optimality is never claimed (phase 1 doesn't certify it).
 */
export function resultLabel(r: Found, budgetMs: number, extended = false, alwaysOn = false): Label {
  // `budgetMs` is the limit of the run that produced this result. After "Keep proving" that run restarted the proof from the
  // best build with the whole budget so far, so the elapsed total (all runs) is longer than its own limit.
  const s = fmt(budgetMs / 1000, 0);
  const cutShort =
    r.status !== 'partial'
      ? null
      : extended
        ? `The latest proof run was cut short at its ${s} s time limit (each Keep proving restarts the proof from this build with the whole time so far).`
        : `The search was cut short at the ${s} s time limit.`;
  if (r.proven) return { proven: true, title: 'Proven best', detail: alwaysOn ? 'for always-on effects' : 'for these settings', cutShort: null };
  const gap = r.gapPct;
  const detail = gap !== null && Number.isFinite(gap) && gap < GAP_SHOWN_BELOW ? `within ${fmt(gap, 1)}% of the best possible` : null;
  return { proven: false, title: 'Best found · not proven', detail, cutShort };
}

export const tiersText = (a: Scored['abilities']): string => a.map((x) => (x === 'locked' ? '–' : String(x))).join(' / ');
