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
  /** M54: the weapon and melee figures the `melee`, `heavy_melee`, `weapon_damage_increase` and `weapon_power` scales read. */
  weapon: WeaponScaleInputs;
}

/**
 * M54 (gate rulings S1–S3): the hero's weapon and melee figures an ability prop's weapon or melee scale reads. Built from the
 * resolved stats only (never from ability props), so there is no cycle. Each `…Assumptions` lists the assumptions that change
 * that figure in this build (empty when none does), for the values that read it.
 */
export interface WeaponScaleInputs {
  /** L: light melee before mitigation, exactly as the `melee.light` row builds it (M5, A17). */
  lightMelee: number;
  lightMeleeAssumptions: readonly AssumptionId[];
  /** H: heavy melee before mitigation, exactly as the `melee.heavy` row builds it (M5, A17, A8, A23). */
  heavyMelee: number;
  /** Also A160 when a heavy melee % with its own cooldown is active (S18): the scale applies it to every cast. */
  heavyMeleeAssumptions: readonly AssumptionId[];
  /** B: the primary weapon's per-bullet damage without flat weapon damage (M3: base + boons [+ A8 spirit part], × weapon %). */
  bullet: number;
  bulletAssumptions: readonly AssumptionId[];
  /** The primary weapon's bullets per burst. */
  bulletsPerBurst: number;
  /** The `weapon_damage_pct` stat in percent points (items, investment, active conditional items, what-if extra; A1). */
  weaponDamagePct: number;
  weaponDamageAssumptions: readonly AssumptionId[];
}

/**
 * M54: the inputs of a context that deliberately resolves "at zero stats" (stat modifier values, condition thresholds, the
 * charged check): every weapon and melee figure 0, so a weapon or melee scale adds nothing there. The stats themselves are
 * built from such values, so reading the weapon figures there would be a cycle.
 */
export const NO_WEAPON_SCALE: Readonly<WeaponScaleInputs> = Object.freeze({
  lightMelee: 0, lightMeleeAssumptions: Object.freeze([]), heavyMelee: 0, heavyMeleeAssumptions: Object.freeze([]), bullet: 0,
  bulletAssumptions: Object.freeze([]), bulletsPerBurst: 0, weaponDamagePct: 0, weaponDamageAssumptions: Object.freeze([]),
});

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
  /**
   * What the value is multiplied by: the stack count of a `stacks` condition (else 1), times `share` for a timed condition (M57).
   */
  mult: number;
  /** M57: the share of time a timed condition is up (steady or the fight's), already inside `mult`. */
  share?: number;
  /** M57: the stack count (1 for a toggle) a timed condition's `mult` was built from. */
  stacks?: number;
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
