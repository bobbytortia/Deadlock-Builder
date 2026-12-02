import type { AbilityState, BuildInputDraft, Dataset, StageId, TargetInput } from '@dbm/schema';
import type { OptSettings } from '../optimiser/settings';
import { normaliseLane, type LaneSettings } from '../lane/settings';

export const MAX_ITEMS = 12;
export const BASE_SLOTS = 9;
export const MAX_BOONS = 35;

export type Abilities = [AbilityState, AbilityState, AbilityState, AbilityState];

export interface Combat {
  distanceMeters: number;
  headshotRate: number;
  /** M42: seconds the target stays in a ground effect per cast (0–30, default 1.5). */
  groundStaySeconds: number;
}

/** M42: the default time in ground effects. */
export const DEFAULT_GROUND_STAY_SECONDS = 1.5;

/** Where a build came from: a community build at a stage. `edited` flips once the user changes anything. */
export interface BuildOrigin {
  id: number;
  v: number;
  s: StageId;
  name: string | null;
  edited: boolean;
}

export interface BuildState {
  heroKey: string | null;
  boons: number;
  abilities: Abilities;
  items: string[];
  conditions: Record<string, boolean | number>;
  combat: Combat;
  target: Required<TargetInput>;
  origin?: BuildOrigin;
}

export const DEFAULT_TARGET: Required<TargetInput> = {
  maxHealth: 2500,
  currentHealthPct: 100,
  bulletResistPct: 0,
  spiritResistPct: 0,
  meleeResistPct: 0,
  critReductionPct: 0,
};

export const TARGET_PRESETS: Array<{ name: string; target: Required<TargetInput> }> = [
  { name: 'Training dummy', target: { ...DEFAULT_TARGET, bulletResistPct: 0, spiritResistPct: 0, meleeResistPct: 0 } },
  { name: 'Squishy', target: { ...DEFAULT_TARGET, maxHealth: 2500, bulletResistPct: 0, spiritResistPct: 0 } },
  { name: 'Tanky', target: { ...DEFAULT_TARGET, maxHealth: 5000, bulletResistPct: 35, spiritResistPct: 30 } },
];

export function emptyBuild(): BuildState {
  return {
    heroKey: null,
    boons: 0,
    abilities: ['locked', 'locked', 'locked', 'locked'],
    items: [],
    conditions: {},
    combat: { distanceMeters: 0, headshotRate: 0, groundStaySeconds: DEFAULT_GROUND_STAY_SECONDS },
    target: { ...DEFAULT_TARGET },
  };
}

export type BuildAction =
  | { type: 'selectHero'; heroKey: string | null }
  | { type: 'setBoons'; boons: number }
  | { type: 'setAbility'; slot: 0 | 1 | 2 | 3; state: AbilityState }
  | { type: 'addItem'; key: string }
  | { type: 'removeItem'; key: string }
  | { type: 'setCondition'; id: string; value: boolean | number }
  | { type: 'setCombat'; patch: Partial<Combat> }
  | { type: 'setTarget'; patch: Partial<Required<TargetInput>> }
  | { type: 'load'; state: BuildState };

export function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

export type AddCheck = 'ok' | 'full' | 'duplicate';
export function canAdd(state: BuildState, key: string): AddCheck {
  if (state.items.includes(key)) return 'duplicate';
  if (state.items.length >= MAX_ITEMS) return 'full';
  return 'ok';
}

function reduceBuild(state: BuildState, action: BuildAction): BuildState {
  switch (action.type) {
    case 'selectHero':
      if (action.heroKey === state.heroKey) return state;
      {
      const { origin: _origin, ...rest } = state;
      return { ...rest, heroKey: action.heroKey, items: [], abilities: ['locked', 'locked', 'locked', 'locked'], conditions: {} };
    }
    case 'setBoons':
      return { ...state, boons: Math.round(clamp(action.boons, 0, MAX_BOONS)) };
    case 'setAbility': {
      const abilities = [...state.abilities] as Abilities;
      abilities[action.slot] = action.state;
      return { ...state, abilities };
    }
    case 'addItem':
      if (canAdd(state, action.key) !== 'ok') return state;
      return { ...state, items: [...state.items, action.key] };
    case 'removeItem':
      return { ...state, items: state.items.filter((k) => k !== action.key) };
    case 'setCondition':
      return { ...state, conditions: { ...state.conditions, [action.id]: action.value } };
    case 'setCombat':
      return {
        ...state,
        combat: {
          distanceMeters: clamp(action.patch.distanceMeters ?? state.combat.distanceMeters, 0, 200),
          headshotRate: clamp(action.patch.headshotRate ?? state.combat.headshotRate, 0, 1),
          groundStaySeconds: clamp(action.patch.groundStaySeconds ?? state.combat.groundStaySeconds, 0, 30),
        },
      };
    case 'setTarget': {
      const t = { ...state.target, ...action.patch };
      return {
        ...state,
        target: {
          maxHealth: Math.max(1, Number.isFinite(t.maxHealth) ? t.maxHealth : 1),
          currentHealthPct: clamp(t.currentHealthPct, 0, 100),
          bulletResistPct: clamp(t.bulletResistPct, -100, 100),
          spiritResistPct: clamp(t.spiritResistPct, -100, 100),
          meleeResistPct: clamp(t.meleeResistPct, -100, 100),
          critReductionPct: clamp(t.critReductionPct, -100, 100),
        },
      };
    }
    case 'load':
      return action.state;
  }
}

export function buildReducer(state: BuildState, action: BuildAction): BuildState {
  const next = reduceBuild(state, action);
  if (action.type === 'load' || next === state || !next.origin || next.origin.edited) return next;
  return { ...next, origin: { ...next.origin, edited: true } };
}

/** The engine input for a build. Hero must be set. */
export function toDraft(state: BuildState): BuildInputDraft | null {
  if (!state.heroKey) return null;
  return {
    heroKey: state.heroKey,
    boons: state.boons,
    abilities: state.abilities,
    items: state.items,
    conditions: state.conditions,
    combat: state.combat,
    target: state.target,
  };
}

/* ───────────── app-level state (single build or compare) ───────────── */

export interface AppState {
  mode: 'build' | 'compare';
  left: BuildState;
  right: BuildState;
  /** Best build tab settings (shared as `o` in a `#b=` link). Absent means the defaults. */
  opt?: OptSettings;
  /** Lane tab settings (shared as `l` in a `#b=` link). Absent means the defaults. */
  lane?: LaneSettings;
}

export type AppAction =
  | { type: 'build'; side: 'left' | 'right'; action: BuildAction }
  | { type: 'enterCompare' }
  | { type: 'exitCompare' }
  | { type: 'swap' }
  | { type: 'replace'; state: AppState }
  | { type: 'setOpt'; opt: OptSettings }
  | { type: 'setLane'; lane: LaneSettings };

export function initialApp(): AppState {
  return { mode: 'build', left: emptyBuild(), right: emptyBuild() };
}

export function appReducer(state: AppState, a: AppAction): AppState {
  switch (a.type) {
    case 'build': {
      const next = buildReducer(state[a.side], a.action);
      let result: AppState = { ...state, [a.side]: next };
      // A hero is unique in a match: changing your hero clears a lane pick that now duplicates it.
      if (a.side === 'left' && state.lane && next.heroKey !== state.left.heroKey) {
        result = { ...result, lane: normaliseLane(state.lane, next.heroKey) };
      }
      // Compare mode shares the target and combat settings.
      if (state.mode === 'compare' && (a.action.type === 'setTarget' || a.action.type === 'setCombat')) {
        const other = a.side === 'left' ? 'right' : 'left';
        result = { ...result, [other]: { ...state[other], target: next.target, combat: next.combat } };
      }
      return result;
    }
    case 'enterCompare':
      return { ...state, mode: 'compare', right: { ...state.left, items: [...state.left.items], conditions: { ...state.left.conditions } } };
    case 'swap':
      return { ...state, left: state.right, right: state.left };
    case 'exitCompare':
      return { ...state, mode: 'build' };
    case 'replace':
      return a.state;
    case 'setOpt':
      return { ...state, opt: a.opt };
    case 'setLane':
      return { ...state, lane: normaliseLane(a.lane, state.left.heroKey) };
  }
}

/* ───────────── derived display numbers (not damage maths) ───────────── */

export function abilityPointsUsed(dataset: Dataset, state: BuildState): { points: number; unlocks: number } {
  let points = 0;
  let unlocks = 0;
  const hero = dataset.heroes.find((h) => h.key === state.heroKey);
  hero?.abilityKeys.forEach((key, i) => {
    const st = state.abilities[i] ?? 'locked';
    if (st === 'locked') return;
    unlocks++;
    const ab = dataset.abilities.find((a) => a.key === key);
    if (!ab) return;
    for (let t = 0; t < st; t++) points += ab.upgrades[t]?.cost ?? 0;
  });
  return { points, unlocks };
}

export function levelInfo(dataset: Dataset, boons: number) {
  return dataset.levels[Math.min(boons, dataset.levels.length - 1)];
}

export type Category = 'weapon' | 'spirit' | 'vitality';

export function spendByCategory(dataset: Dataset, items: string[]): Record<Category, number> {
  const spend: Record<Category, number> = { weapon: 0, spirit: 0, vitality: 0 };
  const byKey = new Map(dataset.items.map((i) => [i.key, i]));
  for (const k of items) {
    const it = byKey.get(k);
    if (it) spend[it.slot] += it.cost;
  }
  return spend;
}

/** Investment bonus is cumulative: the last step whose threshold the spend reaches. */
export function investmentBonus(dataset: Dataset, cat: Category, spend: number): number {
  let bonus = 0;
  for (const step of dataset.investment[cat]) if (spend >= step.threshold) bonus = step.bonus;
  return bonus;
}
