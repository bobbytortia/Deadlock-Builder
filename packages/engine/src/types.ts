import type {
  Ability,
  AssumptionId,
  BuildInput,
  ConditionDef,
  Dataset,
  DamageScope,
  Hero,
  Item,
  ModelStatus,
  PropMap,
  ResolvedStats,
  StatKey,
  TracedNumber,
  TraceStep,
} from '@dbm/schema';
import type { MitEnv } from './mitigation.ts';

/** Something that owns props, upgrades, modifiers and damage profiles: an ability or an item. */
export interface Owner {
  kind: 'ability' | 'item';
  key: string;
  name: string;
  props: PropMap;
  /** Empty for items. */
  upgrades: Ability['upgrades'] | [];
  /** Upgrade tier bought (0 = base). Items are always 0. */
  state: number;
  slot: 1 | 2 | 3 | 4 | null;
  modelStatus: ModelStatus;
  modelNotes: string | null;
  /** M53 (S17): an ability whose charges do not stack on one target. */
  chargesStack?: false;
  conditions: ConditionDef[];
  damage: Ability['damage'];
  modifiers: Ability['modifiers'];
}

export interface ResolveCtx {
  sp: number;
  boons: number;
  durationPct: number;
  rangePct: number;
  cooldownPct: number;
  charges: number;
}

export interface Resolved {
  value: number;
  approximate: boolean;
  assumptions: AssumptionId[];
  trace: TraceStep[];
  notes: string[];
}

export interface ActiveMod {
  mod: Ability['modifiers'][number];
  owner: Owner;
  /** Stack count for `stacks` conditions, otherwise 1. */
  mult: number;
}

export interface EnemyMod {
  stat: StatKey;
  scope: DamageScope;
  value: number;
  ownerKey: string;
  citation: Ability['modifiers'][number]['citation'];
}

export interface StatsMeta {
  /** Assumptions that touch the weapon numbers (A1, A8, A10). */
  weaponAssumptions: AssumptionId[];
  notAppliedNotes: string[];
}

export type { BuildInput, Dataset, Hero, Item, TracedNumber };

/** Everything a source builder needs. */
export interface Env {
  input: BuildInput;
  hero: Hero;
  stats: ResolvedStats;
  ctx: ResolveCtx;
  mit: MitEnv;
  /** Assumptions behind the weapon stats (A1, A8, A10). */
  weaponAssumptions: AssumptionId[];
  notApplied: string[];
  /** Hits per second of the primary weapon (bullets × pellets / s). */
  weaponHps: number;
  /** M6: hero may deal no damage beyond its falloff end range (Apollo, Graves, Bebop, Drifter). */
  rangeLimited: boolean;
  /**
   * M22: the triggering hit's damage after amps and before mitigation, for `amountPctOfHit`.
   * Set for item profiles only: weapon bullet, light melee, first ability hit. `abilityFinal` (M33) is the final damage
   * (after resist) of the ability hit that triggers the item: the first one reaching the item's threshold, else the first hit.
   */
  triggerHit?: { bullet: number; melee: number | null; ability: number | null; baseBullet: number; abilityFinal?: number };
  /** M35: flat clip rounds from `magazineLimited` modifiers; they count in the shown clip but not in the sustained reload cycle. */
  limitedClipFlat: number;
}
