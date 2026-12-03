/**
 * Public contract of @dbm/engine. The engine is pure: no I/O, no globals, no Date/Math.random.
 *
 *   computeBuild(dataset, input) → BuildReport
 *   sweep(dataset, input, param, values) → SweepPoint[]        (data for the UI's charts)
 *
 * Inputs are zod schemas because the UI decodes them from share URLs (untrusted input).
 * Outputs are plain TS types; the engine builds them, so runtime validation isn't needed.
 */
import { z } from 'zod';
import type { AssumptionId, CitationId } from './citations.ts';
import { DamageScope, InternalKey } from './common.ts';
import { StatKey } from './effects.ts';
import type { DamageProfileKind } from './effects.ts';
import type { DamageType, ModelStatus, Unit } from './common.ts';

/* ───────────────────────────── inputs ───────────────────────────── */

/** `locked` = no ability point spent yet; 0 = unlocked at base; 1–3 = upgrade tiers bought. */
export const AbilityState = z.union([z.literal('locked'), z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
export type AbilityState = z.infer<typeof AbilityState>;

export const TargetInput = z.object({
  maxHealth: z.number().positive().default(2500),
  currentHealthPct: z.number().min(0).max(100).default(100),
  /** Target's own resists in percent (before your shred). Can be negative. */
  bulletResistPct: z.number().min(-100).max(100).default(0),
  spiritResistPct: z.number().min(-100).max(100).default(0),
  meleeResistPct: z.number().min(-100).max(100).default(0),
  /** Target's crit reduction (raw CritDamageReceivedPercent, Damage Resistance § Crit Reduction). */
  critReductionPct: z.number().min(-100).max(100).default(0),
});
export type TargetInput = z.infer<typeof TargetInput>;

/** A debuff a teammate already puts on the target (lane mode); merged into the enemy mods so it combines like an owned one. */
export const TargetMod = z.object({ stat: StatKey, scope: DamageScope, value: z.number(), ownerKey: z.string() });
export type TargetMod = z.infer<typeof TargetMod>;

export const BuildInput = z.object({
  heroKey: InternalKey,
  /** 0–35 (Data:SoulUnlockData has 35 boons). */
  boons: z.number().int().min(0).max(35),
  abilities: z.tuple([AbilityState, AbilityState, AbilityState, AbilityState]),
  /** Item keys in slot order. 9 base slots + 3 extra slots (Items page). Duplicates are not allowed. */
  items: z.array(InternalKey).max(12),
  /** Condition id → on/off (toggle) or stack count (stacks). Missing ids use the condition's default. */
  conditions: z.record(z.string(), z.union([z.boolean(), z.number().int().nonnegative()])).default({}),
  combat: z
    .object({
      /** Distance to the target in metres, for falloff. Default 0 (no falloff). */
      distanceMeters: z.number().min(0).max(200).default(0),
      /** Fraction of bullets that hit the head, 0–1. Blends crit and non-crit damage. */
      headshotRate: z.number().min(0).max(1).default(0),
      /**
       * M42: seconds the target stays in a ground effect (a `zone` profile or condition) after each cast, 0–30. Default 1.5.
       * 0 = the contact tick only; at or above the effect's duration = the full duration.
       */
      groundStaySeconds: z.number().min(0).max(30).default(1.5),
    })
    .default({ distanceMeters: 0, headshotRate: 0, groundStaySeconds: 1.5 }),
  target: TargetInput.default({
    maxHealth: 2500,
    currentHealthPct: 100,
    bulletResistPct: 0,
    spiritResistPct: 0,
    meleeResistPct: 0,
    critReductionPct: 0,
  }),
  /** "What if" extras used by sweeps and charts; 0 in normal builds. */
  extra: z
    .object({ spiritPower: z.number().default(0), weaponDamagePct: z.number().default(0), fireRatePct: z.number().default(0) })
    .default({ spiritPower: 0, weaponDamagePct: 0, fireRatePct: 0 }),
  /** Debuffs teammates already put on the target; they combine by M8/M9 as if this build owned them. */
  targetMods: z.array(TargetMod).default([]),
});
export type BuildInput = z.infer<typeof BuildInput>;
/** What callers may pass in (defaults not yet applied). */
export type BuildInputDraft = z.input<typeof BuildInput>;

/* ───────────────────────────── outputs ───────────────────────────── */

/** One step of a calculation, shown in the UI's "why this number" trace. */
export interface TraceStep {
  label: string; // e.g. "Spirit scaling: 2.2 × 84 SP"
  op: 'base' | 'add' | 'mul' | 'sub' | 'set' | 'clamp';
  operand: number;
  result: number; // running value after this step
  /** Ability, item or hero key that contributed, or null for game mechanics. */
  sourceKey: string | null;
  citation: CitationId | null;
  assumption: AssumptionId | null;
}

export interface TracedNumber {
  value: number;
  unit: Unit;
  trace: TraceStep[];
}

/** The build's resolved stats (all items, investment bonuses, boons, toggled conditions). */
export type ResolvedStats = Record<StatKey, TracedNumber> & {
  bulletDamage: TracedNumber; // per bullet, after weapon % and flat
  roundsPerSecond: TracedNumber;
  clipSize: TracedNumber;
  maxHealth: TracedNumber;
};

export interface DamageSourceResult {
  /** Stable id: `weapon`, `weapon.alt`, `melee.light`, `melee.heavy`, `<ability_key>.<profile_id>`, `<item_key>.<profile_id>`. */
  id: string;
  label: string;
  origin:
    | { kind: 'weapon' | 'alt_fire' | 'melee_light' | 'melee_heavy'; key: string }
    | { kind: 'ability'; key: string; slot: 1 | 2 | 3 | 4 }
    | { kind: 'item'; key: string };
  damageType: DamageType;
  profileKind: DamageProfileKind | 'weapon' | 'melee';
  /** One hit, tick or proc, at each stage of the pipeline. */
  perHit: {
    raw: number; // after scaling and flat bonuses, before amps
    afterAmps: number;
    final: number; // after falloff, crit blend, resist and shred: what the target loses
  };
  /** Hits/ticks per use (cast, proc, magazine); null when not meaningful. */
  hitsPerUse: number | null;
  perUse: number | null; // total final damage per use
  perSecond: number | null; // while active (weapon: while firing)
  /** Averaged over the full cycle: weapon including reload, ability including cooldown. */
  sustainedPerSecond: number | null;
  durationSeconds: number | null;
  cooldownSeconds: number | null;
  /**
   * M53: on every row of an ability that uses charges (time-charged, `AbilityCharges` ≥ 1 at its tier): the charge count with
   * bonus charges (`ability_charges`) and the minimum gap between casts (`AbilityCooldownBetweenCharge`, 0 if absent). Absent
   * on other rows. Each charge is restored after `cooldownSeconds`, one at a time.
   */
  charges?: { count: number; gapSeconds: number };
  /** Damage to extra targets (chains, jumps), reported separately and not included above. */
  extraTargets: { count: number; perTarget: number } | null;
  /** For build-up profiles: shots needed to trigger at the current distance. */
  shotsToTrigger: number | null;
  approximate: boolean;
  modelStatus: ModelStatus;
  assumptions: AssumptionId[];
  trace: TraceStep[];
}

/** Abilities or items the engine can't total. Shown as a list of scaled values with an "approximate" badge. */
export interface UnmodelledSource {
  origin: { kind: 'ability' | 'item'; key: string };
  name: string;
  notes: string | null;
  values: Array<{ key: string; label: string | null; value: number; unit: Unit }>;
}

export interface BuildWarning {
  code:
    | 'unknown_hero'
    | 'unknown_item'
    | 'duplicate_item'
    | 'too_many_items'
    | 'ability_points_exceeded' // tiers bought cost more points than the boon level provides
    | 'ability_unlocks_exceeded'
    | 'unknown_condition'
    | 'negative_damage_clamped'; // an ability's damage resolved below 0 and was set to 0
  message: string;
}

export interface BuildReport {
  heroKey: string;
  stats: ResolvedStats;
  sources: DamageSourceResult[];
  unmodelled: UnmodelledSource[];
  summary: {
    weaponDps: number; // while firing, at the input's distance and headshot rate
    weaponSustainedDps: number; // including reload
    /** Every ability's damage cast once per charge (M53: N casts of an ability with N charges; instant + full DoT), plus item procs that trigger once. */
    fullComboDamage: number;
    /**
     * Item proc damage per second **while firing**, at the input's distance and headshot rate: the `perSecond` of item
     * `on_hit_proc` sources triggered by bullets or headshots plus `build_up` sources (a magazine-limited proc counts per
     * bullet). Same time base as `weaponDps`. Extra-target damage is not included.
     */
    procDps: number;
    /**
     * The same rows over the sustained cycle: each row's `sustainedPerSecond` (a row with no sustained figure carries its
     * `perSecond`). Same time base as `weaponSustainedDps`.
     */
    procSustainedDps: number;
  };
  /** True if any number in the report rests on an assumption or an auto-classified profile. */
  approximate: boolean;
  warnings: BuildWarning[];
}

/* ───────────────────────────── sweeps (charts) ───────────────────────────── */

export type SweepParam =
  | { kind: 'boons' } //                          x = boon count
  | { kind: 'extraSpiritPower' } //               x = +SP on top of the build
  | { kind: 'extraWeaponDamagePct' }
  | { kind: 'distanceMeters' }
  | { kind: 'targetBulletResistPct' }
  | { kind: 'targetSpiritResistPct' }
  | { kind: 'abilityTier'; slot: 1 | 2 | 3 | 4 }; // x = 0..3

export interface SweepPoint {
  x: number;
  summary: BuildReport['summary'];
  /** perSecond (or perUse when perSecond is null) for each source id. */
  bySource: Record<string, number>;
}

/** Signatures the engine package must export. */
/* ───────────────────────────── measures (build optimiser) ───────────────────────────── */

export type MeasureKind = 'fight' | 'weapon' | 'combo';
/** M43 (A135): which delivery class a fight measure counts. `any` (or absent) counts every row. */
export type BuildType = 'any' | 'gun' | 'spirit';
/** `fight` requires `windowSeconds` in [3, 30]. */
export interface MeasureSpec {
  kind: MeasureKind;
  windowSeconds?: number;
  /** M43: the fight measure counts only this delivery class (absent = `any`). `weapon` and `combo` ignore it. */
  damage?: BuildType;
}
/** Damage dealt over a fight window (M38): the total and each source's share, keyed by source id. */
export interface FightResult {
  total: number;
  bySource: Record<string, number>;
  /** M43: damage delivered by the weapon and by bullet-triggered rows (and their nested rows), whatever its damage type. */
  gun: number;
  /** M43: damage delivered by abilities, item actives and pulses, ability-triggered procs (and their nested rows), extra casts. */
  spirit: number;
  /** M43: the part of `spirit` from the hero's own ability rows. `gun + spirit = total` (within float error); `abilities ≤ spirit`. */
  abilities: number;
}
/** Effective health (M39): damage the hero absorbs, given the share of enemy damage that is bullets. */
export interface EhpResult {
  ehp: number;
  maxHealth: number;
  bulletResistPct: number;
  spiritResistPct: number;
}

/* ───────────────────────────── lane mode (M41) ───────────────────────────── */

/** One hero in a lane trade: its build and how many heavy melee hits it throws per 10 s (A126). */
export interface LaneHero {
  input: BuildInputDraft;
  heavyMeleePer10s: number;
}
export interface LaneTradeInput {
  you: LaneHero;
  partner: LaneHero | null;
  enemies: [LaneHero] | [LaneHero, LaneHero];
  windowSeconds: number; // 3..30
  /** Owner keys (item keys) whose target mods stay with their owner (do not cross to a teammate). */
  noCross: ReadonlySet<string>;
}
/** Damage one hero deals to one target over the window: `fightDamage` (M38) and heavy melee (M41). */
export interface LaneSideDamage {
  fight: number;
  melee: number;
}
export interface LaneTradeResult {
  trade: number; // out / in; Infinity when in = 0
  out: number; // mean over enemies of outgoing_i / enemy_i max health
  in: number; // incoming / your max health
  yourMaxHealth: number;
  toEnemy: Array<{ you: LaneSideDamage; partner: LaneSideDamage | null; maxHealth: number }>;
  /** Each enemy's damage to you; the cuts are positive percents your side's enemy-output debuffs take off (M41, A127). */
  fromEnemy: Array<LaneSideDamage & { weaponCutPct: number; fireRateCutPct: number }>;
}

export interface EngineApi {
  /** A lane trade over a window (M41): your side's damage share against the enemies' damage share. */
  laneTrade(dataset: import('./dataset.ts').Dataset, t: LaneTradeInput): LaneTradeResult;
  /**
   * `laneTrade` for many builds of "you" in one fixed lane: the partner and enemies are evaluated once and their damages are
   * cached by what your build changes about them. `laneTrader(dataset, lane)(you)` equals `laneTrade(dataset, { ...lane, you })`.
   */
  laneTrader(dataset: import('./dataset.ts').Dataset, lane: Omit<LaneTradeInput, 'you'>): (you: LaneHero) => LaneTradeResult;
  /** Share of a window (0..1) a debuff of `durationS`, cast at t = 0 and every `cooldownS`, is up (M41). */
  debuffUptime(durationS: number, cooldownS: number, windowS: number): number;
  /** The build's own active `target: 'enemy'` modifiers (without the parry amp and without `input.targetMods`). */
  targetDebuffs(dataset: import('./dataset.ts').Dataset, input: BuildInputDraft): TargetMod[];
  computeBuild(dataset: import('./dataset.ts').Dataset, input: BuildInputDraft): BuildReport;
  sweep(
    dataset: import('./dataset.ts').Dataset,
    input: BuildInputDraft,
    param: SweepParam,
    values: number[],
  ): SweepPoint[];
  /** Damage over a fight window of `windowSeconds` seconds (M38). */
  /** `damage` (M43 build type): channel abilities are cast only when they raise that class's value (M49); default `any`. */
  fightDamage(dataset: import('./dataset.ts').Dataset, input: BuildInputDraft, windowSeconds: number, damage?: BuildType): FightResult;
  /** One number for a build: a fight window, sustained weapon DPS (with procs), or the full combo. */
  measure(dataset: import('./dataset.ts').Dataset, input: BuildInputDraft, spec: MeasureSpec): number;
  /** Effective health (M39). `bulletShare` is the share of enemy damage taken as bullets (default 0.5). */
  effectiveHp(dataset: import('./dataset.ts').Dataset, input: BuildInputDraft, bulletShare?: number): EhpResult;
  /**
   * `computeBuild` for one item set under many ability-tier sets, sharing the item-dependent work.
   * `result[i]` is deep-equal to `computeBuild(dataset, { ...base, abilities: tierSets[i] })`.
   */
  computeTierVariants(
    dataset: import('./dataset.ts').Dataset,
    base: BuildInputDraft,
    tierSets: ReadonlyArray<BuildInput['abilities']>,
  ): BuildReport[];
}
