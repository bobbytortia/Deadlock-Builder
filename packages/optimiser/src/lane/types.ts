import type { BuildInput, BuildInputDraft, CommunityBuild } from '@dbm/schema';
import type { Settings } from '../types.ts';

/** One lane-mode question (spec lane-mode §5–§6): your hero, the lane, the budget and the window. */
export interface LaneRequest {
  heroKey: string;
  partnerKey: string | null;
  enemyKeys: [string] | [string, string];
  souls: number;
  windowSeconds: number;
  settings: Settings;
  /** The most-played snapshot build per partner/enemy hero key (null = none), chosen on the main thread. */
  builds: Record<string, CommunityBuild | null>;
}

/** A partner's or enemy's build in the lane, and where it came from. */
export interface Loadout {
  heroKey: string;
  input: BuildInputDraft;
  source: { kind: 'build'; name: string; matches: number } | { kind: 'none' };
}

/** A trade (M41) with its two sides as percents: outPct/inPct = out/in × 100. `trade` is Infinity when in = 0. */
export interface Verdict {
  trade: number;
  outPct: number;
  inPct: number;
}

/** One candidate alone on the empty build: its value (trade ratio − 1, %), the offence and defence parts and why. */
export interface RankedItem {
  key: string;
  valuePct: number;
  offencePct: number;
  defencePct: number;
  why: string;
}

export interface LaneResult {
  status: 'ok';
  /** The empty build (best tiers) in this lane. */
  base: Verdict;
  suggested: { items: string[]; abilities: BuildInput['abilities']; verdict: Verdict };
  ranked: RankedItem[];
  /** Partner (if any), then the enemies in order. */
  loadouts: Loadout[];
  /** Hero keys in this lane counted as melee-heavy (A125). */
  meleeHeavy: string[];
  /** Your suggested build against enemy 1 alone, for the normal calculator: enemy 1's resolved stats as the target, no target mods. */
  youVsEnemy1: BuildInputDraft;
}

/** Test hooks (controller ruling R2). */
export interface LaneHooks {
  /** Replaces MELEE_HEAVY for this call. */
  meleeHeavy?: Readonly<Record<string, string>>;
  /** true: no candidates at all (the "nothing helps" case). */
  excludeCandidates?: boolean;
  /** true: search every valid tier set instead of the non-dominated ones (the A132 equality test). */
  exhaustiveTiers?: boolean;
  /** true: leave out the best-single comparison after the greedy buy and swaps (ruling R9's test). */
  skipBestSingleGuard?: boolean;
  /** Keep only these candidate keys (problem order kept): builds a lane where greedy alone loses (ruling R9's test). */
  onlyCandidates?: readonly string[];
}
