/**
 * Modifiers, conditions and damage profiles.
 *
 * These are the "semantics" layer on top of raw numbers (discovery §5.3). They come from:
 *   - automatic mapping of item Innate stats (ingest's stat-key map; an unknown key fails the run)
 *   - automatic classification of ability card props (modelStatus `auto`)
 *   - hand-written curation files in packages/ingest/curation (modelStatus `curated`)
 */
import { z } from 'zod';
import { AssumptionId, CitationId } from './citations.ts';
import { DamageScope, DamageType, ValueRef } from './common.ts';

/**
 * Stats a modifier can change. Percent stats use percentage numbers (25 means +25%).
 * Defensive stats are included so the UI can show them and a build can be used as a target later.
 */
export const StatKey = z.enum([
  // weapon
  'weapon_damage_pct', //        BaseAttackDamagePercent + Weapon investment (Weapon Damage page)
  'flat_weapon_damage', //       added after the % multiplier (Weapon Damage § Flat Weapon Damage)
  'headshot_flat_damage', //     Headshot Booster / Headhunter style
  'fire_rate_pct', //            BonusFireRate
  'clip_size_pct', //            BonusClipSizePercent
  'clip_size_flat',
  'bullet_speed_pct',
  'falloff_range_pct', //        BonusAttackRangePercent
  'crit_bonus_scale_pct', //     Crit Bonus Scale (Weapon Damage § Crit Multiplier)
  'melee_damage_pct', //         BonusMeleeDamagePercent
  // spirit
  'spirit_power', //             flat: TechPower / SpiritPower + Spirit investment
  'spirit_power_pct', //         TechPowerPercent; % sources multiply together (Spirit Power § Bonus Spirit Power)
  'ability_duration_pct',
  'ability_range_pct',
  'ability_cooldown_pct', //     reduction, as a positive percent
  'ability_charges',
  // offence vs target (applied with target: 'enemy')
  'bullet_resist_shred', //      Damage Resistance § Resistance Reduction (percent)
  'spirit_resist_shred',
  'amp_additive', //             Damage Amplification § additive pool (percent; negative = reduction)
  'amp_multiplicative', //       Damage Amplification § multiplicative (percent)
  'amp_instance', //             Damage Amplification § instance (percent)
  'spirit_damage_reduction', //  Silencer / Afterburn T2: adds with itself, multiplies against everything else
  // defensive / sustain (displayed; not used in outgoing damage)
  'max_health',
  'max_health_pct', //           Vitality investment
  'bullet_resist',
  'spirit_resist',
  'melee_resist',
  'bullet_lifesteal_pct',
  'spirit_lifesteal_pct',
]);
export type StatKey = z.infer<typeof StatKey>;

/**
 * A UI toggle or input that gates conditional effects. Ids are globally unique and namespaced:
 *   `item.<item_key>.<name>`, `ability.<ability_key>.<name>`, or `global.<name>` for shared ones
 *   (e.g. `global.target_parried`).
 */
export const ConditionDef = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('toggle'),
    id: z.string().regex(/^(item|ability|global)\.[a-z0-9_.]+$/),
    label: z.string().min(1),
    default: z.boolean(),
  }),
  z.object({
    kind: z.literal('stacks'),
    id: z.string().regex(/^(item|ability|global)\.[a-z0-9_.]+$/),
    label: z.string().min(1),
    max: ValueRef,
    default: z.number().int().nonnegative(),
  }),
]);
export type ConditionDef = z.infer<typeof ConditionDef>;

/** Fields shared by modifiers and damage profiles: gating, provenance, honesty flags. */
const EffectCommon = {
  id: z.string().min(1), // unique within its owning ability or item
  /** Effect applies only when this condition is on. For `stacks` conditions, the value is multiplied by the stack count. */
  condition: z.string().nullable(),
  /** For abilities: the minimum upgrade tier (0 = base) that enables the effect. Items always use 0. */
  minTier: z.number().int().min(0).max(3),
  citation: CitationId.nullable(),
  assumptions: z.array(AssumptionId),
  /** True when the UI must show the "approximate" badge on numbers this effect touches. */
  approximate: z.boolean(),
};

export const Modifier = z.object({
  ...EffectCommon,
  stat: StatKey,
  /** `self` buffs the build's hero; `enemy` debuffs the target (shred, amps). */
  target: z.enum(['self', 'enemy']),
  value: ValueRef,
  scope: DamageScope,
});
export type Modifier = z.infer<typeof Modifier>;

const DamageCommon = {
  ...EffectCommon,
  label: z.string().min(1),
  damageType: DamageType,
  /** Distance falloff applies (bullets, some weapon-based procs, build-up). */
  falloff: z.boolean(),
  /** Can headshot-crit (abilities with their own crit % set `critBonusPct`). */
  canCrit: z.boolean(),
  /** Replaces the weapon's +65% crit bonus for abilities such as Kinetic Carbine (Weapon Damage § Crit Multiplier). */
  critBonusPct: ValueRef.nullable(),
  /** Additive amps don't apply to flat values or bonus-weapon-scaling abilities (Damage Amplification § Bugs). */
  additiveAmpsApply: z.boolean(),
};

/**
 * How one damage component works. Every curated profile cites a wiki page.
 * Every raw prop it references is checked at ingest.
 */
export const DamageProfile = z.discriminatedUnion('kind', [
  /** One hit, or `hits` identical hits (e.g. Sleep Dagger, Napalm impact). */
  z.object({ ...DamageCommon, kind: z.literal('instant'), amount: ValueRef, hits: ValueRef }),
  /** Damage per second for a duration, delivered in ticks (e.g. Afterburn burn, Flame Dash). */
  z.object({
    ...DamageCommon,
    kind: z.literal('dot'),
    dps: ValueRef,
    duration: ValueRef,
    /** Seconds between ticks; null means continuous (total = dps × duration). Tick rounding is assumption A5. */
    tickInterval: ValueRef.nullable(),
  }),
  /** Fixed damage every `interval` seconds while active (e.g. Torment Pulse). */
  z.object({
    ...DamageCommon,
    kind: z.literal('pulse'),
    perPulse: ValueRef,
    interval: ValueRef,
    duration: ValueRef,
  }),
  /** Percentage-of-health damage (e.g. Toxic Bullets bleed). */
  z.object({
    ...DamageCommon,
    kind: z.literal('percent_health'),
    percentPerSecond: ValueRef,
    of: z.enum(['max', 'current']),
    duration: ValueRef,
    tickInterval: ValueRef.nullable(),
  }),
  /** Extra damage triggered by another hit (e.g. Tesla Bullets, Mystic Shot, Spirit Strike, Headshot Booster). */
  z.object({
    ...DamageCommon,
    kind: z.literal('on_hit_proc'),
    trigger: z.enum(['bullet', 'headshot', 'melee', 'ability_damage']),
    amount: ValueRef,
    procChancePct: ValueRef.nullable(), // null = always
    cooldown: ValueRef.nullable(), // seconds; null = none
    /** Extra hits from chaining or jumping; null = only the main target. Reported separately from main-target damage. */
    extraTargets: ValueRef.nullable(),
  }),
  /**
   * Build-up meter: each hit fills `perHitPct` and the status fires at 100%.
   * The engine reports shots to trigger; the triggered damage is the nested profile.
   * Falloff applies to build-up (Build-Up page).
   */
  z.object({
    ...DamageCommon,
    kind: z.literal('build_up'),
    perHitPct: ValueRef,
    trigger: z.enum(['bullet', 'bullet_or_melee']),
    onTrigger: z.string().min(1), // id of another DamageProfile on the same owner
  }),
]);
export type DamageProfile = z.infer<typeof DamageProfile>;
export type DamageProfileKind = DamageProfile['kind'];
