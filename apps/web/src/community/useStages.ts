/** Stage numbers for community builds. All damage maths is the engine's (spec §6.2 step 6). */
import { useEffect, useMemo, useState } from 'react';
import { STAGES, walkStages, type Stage } from '@dbm/builds';
import type { BuildInputDraft, BuildReport, CommunityBuild, Dataset, StageId } from '@dbm/schema';
import { useData } from '../data/dataset';
import { runEngine, type ReportState } from '../engine';
import type { BuildState } from '../state/build';
import { isApprox, reportAssumptions } from '../components/Results';

/** A build's Late numbers plus the engine's own approximate flag and assumption ids. */
export interface LateInfo {
  summary: BuildReport['summary'];
  approximate: boolean;
  assumptions: string[];
}

export type StageSettings = Pick<BuildState, 'conditions' | 'combat' | 'target'>;

/** The calculator's settings a community stage inherits: combat, target and global conditions only. */
export function stageSettings(left: BuildState, dataset: Dataset): StageSettings {
  const globals = new Set(dataset.globalConditions.map((c) => c.id));
  const conditions: StageSettings['conditions'] = {};
  for (const [id, v] of Object.entries(left.conditions)) if (globals.has(id)) conditions[id] = v;
  return { conditions, combat: left.combat, target: left.target };
}

export function stageDraft(dataset: Dataset, build: CommunityBuild, stage: Stage, s: StageSettings): BuildInputDraft | null {
  const hero = dataset.heroes.find((h) => h.id === build.heroId);
  if (!hero) return null;
  return {
    heroKey: hero.key,
    boons: stage.boons,
    abilities: stage.abilities,
    items: stage.items,
    conditions: s.conditions,
    combat: s.combat,
    target: s.target,
  };
}

export function reportStages(
  dataset: Dataset,
  build: CommunityBuild,
  settings: StageSettings,
  include: ReadonlySet<string>,
): { stages: Stage[]; skipped: string[]; reports: Record<StageId, ReportState> } {
  const { stages, skippedCategories } = walkStages(dataset, build, { includeCategories: include });
  const reports = {} as Record<StageId, ReportState>;
  for (const st of stages) {
    const draft = stageDraft(dataset, build, st, settings);
    reports[st.id] = draft ? runEngine(dataset, draft) : { status: 'error', message: 'hero not in dataset' };
  }
  return { stages, skipped: skippedCategories, reports };
}

export function useStageReports(build: CommunityBuild, settings: StageSettings, include: ReadonlySet<string>) {
  const { dataset } = useData();
  const { conditions, combat, target } = settings;
  return useMemo(
    () => reportStages(dataset, build, { conditions, combat, target }, include),
    [dataset, build, conditions, combat, target, include],
  );
}

const idle = (fn: () => void): (() => void) => {
  if (typeof requestIdleCallback === 'function') {
    const h = requestIdleCallback(fn);
    return () => cancelIdleCallback(h);
  }
  const h = setTimeout(fn, 0);
  return () => clearTimeout(h);
};

const LATE = STAGES.find((s) => s.id === 'late')!;

/** Late summaries for a list of builds, one build per idle tick so the list stays responsive. */
export function useLateSummary(
  builds: CommunityBuild[],
  settings: StageSettings,
): Record<number, LateInfo | null> {
  const { dataset } = useData();
  const { conditions, combat, target } = settings;
  const [out, setOut] = useState<{ builds: CommunityBuild[]; settings: StageSettings; map: Record<number, LateInfo | null> } | null>(null);

  useEffect(() => {
    const s: StageSettings = { conditions, combat, target };
    let i = 0;
    let cancel = (): void => {};
    let map: Record<number, LateInfo | null> = {};
    const step = (): void => {
      const b = builds[i++];
      if (!b) return;
      let summary: LateInfo | null = null;
      try {
        const stage = walkStages(dataset, b).stages.find((x) => x.id === LATE.id);
        const draft = stage ? stageDraft(dataset, b, stage, s) : null;
        const r = draft ? runEngine(dataset, draft) : null;
        if (r?.status === 'ok') {
          const rep = r.report;
          summary = { summary: rep.summary, approximate: rep.approximate || rep.sources.some(isApprox), assumptions: reportAssumptions(rep) };
        }
      } catch {
        summary = null;
      }
      map = { ...map, [b.id]: summary };
      setOut({ builds, settings: s, map });
      cancel = idle(step);
    };
    cancel = idle(step);
    return () => cancel();
  }, [dataset, builds, conditions, combat, target]);

  // Drop results from other settings so old numbers never sit beside new ones.
  const fresh =
    out !== null &&
    out.builds === builds &&
    out.settings.conditions === conditions &&
    out.settings.combat === combat &&
    out.settings.target === target;
  return fresh ? out.map : {};
}
