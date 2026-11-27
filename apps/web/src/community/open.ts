/** Helpers for turning a community build stage into calculator state, plus small display helpers. */
import type { CommunityBuild, Dataset, StageId } from '@dbm/schema';
import type { Stage } from '@dbm/builds';
import { emptyBuild, type BuildState } from '../state/build';
import type { StageSettings } from './useStages';

/** Player-written names are shown as text only; an empty one reads "Untitled build". */
export function buildName(b: Pick<CommunityBuild, 'name'>): string {
  const n = b.name.trim();
  return n === '' ? 'Untitled build' : n;
}

/** Short language chip from the API's numeric language (Valve language index; 0 = English). */
export function languageLabel(n: number): string {
  const table: Record<number, string> = { 0: 'EN', 1: 'DE', 2: 'FR', 3: 'IT', 4: 'KO', 5: 'ES', 6: 'ZH', 7: 'ZH-TW', 8: 'RU', 9: 'TH', 10: 'JA', 11: 'PT', 12: 'PL' };
  return table[n] ?? `Lang ${n}`;
}

/** The calculator state for a stage, with the calculator settings carried over and the origin recorded. */
export function stageState(dataset: Dataset, build: CommunityBuild, stage: Stage, settings: StageSettings): BuildState {
  const hero = dataset.heroes.find((h) => h.id === build.heroId);
  return {
    ...emptyBuild(),
    heroKey: hero ? hero.key : null,
    boons: stage.boons,
    abilities: stage.abilities,
    items: stage.items,
    conditions: { ...settings.conditions },
    combat: { ...settings.combat },
    target: { ...settings.target },
    origin: { id: build.id, v: build.version, s: stage.id, name: buildName(build), edited: false },
  };
}

/* Names of builds seen this session, so a shared link can show the build's name without carrying any text. */
const known = new Map<number, string>();
export const rememberBuilds = (builds: CommunityBuild[]): void => builds.forEach((b) => known.set(b.id, buildName(b)));
export const knownName = (id: number): string | undefined => known.get(id);

export type { StageId };
