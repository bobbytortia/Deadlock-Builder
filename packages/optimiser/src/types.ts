import type { BuildInput, MeasureSpec, TargetInput } from '@dbm/schema';

/** The user's My-build settings the optimiser scores under (the same shape as apps/web's BuildState pick). */
export interface Settings {
  conditions: Record<string, boolean | number>;
  /** `groundStaySeconds`: M42's time in ground effects (the engine's default is 1.5). */
  combat: { distanceMeters: number; headshotRate: number; groundStaySeconds: number };
  target: TargetInput;
}

export interface OptimiseRequest {
  heroKey: string;
  souls: number;
  measure: MeasureSpec;
  /** 0..4: the hard minimum of green (vitality) items. */
  minGreen: number;
  locks: string[];
  excludes: string[];
  settings: Settings;
  bulletShare?: number;
  /** Builds with effective health below this are infeasible. */
  minEhp?: number;
  /** Default 10000. */
  timeLimitMs?: number;
  /** Score with every condition off (docs/specs/always-on-only.md): see `scoringView`. */
  alwaysOnOnly?: boolean;
  /** With `alwaysOnOnly` and a non-fight measure: the window a stored ramp is averaged over (M38). Default 10. */
  rampWindowSeconds?: number;
  /** Keep measure-irrelevant items in the candidates (lane mode values defence and enemy-output debuffs). Default false. */
  skipRelevance?: boolean;
}

export interface Candidate {
  key: string;
  slot: 'weapon' | 'spirit' | 'vitality';
  cost: number;
  tier: number;
  /** Transitive closure of the item's components (never includes the item itself). */
  componentsDeep: string[];
}

export interface Problem {
  req: OptimiseRequest;
  boons: number;
  abilityPoints: number;
  unlocks: number;
  slots: 9 | 12;
  /** Items the search may add (locked items are not in here). */
  candidates: Candidate[];
  locked: Candidate[];
  /** Lookup of every candidate and locked item by key. */
  byKey: Record<string, Candidate>;
  /** Ability-point cost of tiers 1..3 for each ability slot 1..4. */
  tierCosts: Array<[number, number, number]>;
  /** Every valid ability-tier set under the boons' points and unlocks (spec 5.2), computed once. */
  tierSets: BuildInput['abilities'][];
}

export type BuildChoice = { items: string[]; abilities: BuildInput['abilities'] };
/** M43: a build's fight damage over the window: the total and its delivery classes (`abilities` is part of `spirit`). */
export interface FightTotals { total: number; gun: number; spirit: number; abilities: number }
/** `fight`: set on the result's best build and alternatives for the fight measure (the value is the build type's class). */
export type Scored = BuildChoice & { value: number; ehp: number; fight?: FightTotals };

export type OptimiseResult =
  | { status: 'infeasible'; reason: string }
  | {
      status: 'done' | 'partial';
      best: Scored;
      alternatives: Scored[];
      proven: boolean;
      gapPct: number | null;
      evaluated: number;
      elapsedMs: number;
      noGreenEhp: number;
      conditionsRelied: string[];
    };

export type Infeasible = { status: 'infeasible'; reason: string };
