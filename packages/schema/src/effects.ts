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
  'heavy_melee_damage_pct', //   heavy melee only; adds to melee_damage_pct (A23)
  'reload_time_pct', //          positive shortens reload time (M4 reload, M16)
  // spirit
  'spirit_power', //             flat: TechPower / SpiritPower + Spirit investment
  'spirit_power_pct', //         TechPowerPercent; % sources multiply together (Spirit Power § Bonus Spirit Power)
  'ability_duration_pct',
  'ability_range_pct',
  'ability_cooldown_pct', //     reduction, as a positive percent
  'ability_charges',
  'item_cooldown_pct', //        reduction of item cooldowns, positive percent (Transcendent Cooldown)
  // offence vs target (applied with target: 'enemy')
  'bullet_resist_shred', //      Damage Resistance § Resistance Reduction (percent)
  'spirit_resist_shred',
  'amp_additive', //             Damage Amplification § additive pool (percent; negative = reduction)
  'amp_multiplicative', //       Damage Amplification § multiplicative (percent)
  'amp_instance', //             Damage Amplification § instance (percent)
  'enemy_weapon_damage_pct', //  percent, negative = the debuffed hero's weapon damage is cut; inert for your own damage
  'enemy_fire_rate_pct', //      percent, negative = the debuffed hero's fire rate is cut; inert for your own damage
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
    /**
     * M42: the condition holds only while the target stands in a ground area (Alchemical Fire's flask). In the fight measure it
     * counts as on only for the seconds the target stays in it (`combat.groundStaySeconds` after each cast of its owner).
     */
    zone: z.literal(true).optional(),
    /**
     * M57 (G1): the effect lasts this many seconds after each cast of the condition's ability, and counts weighted by the share
     * of time it is up. Ability conditions only (the Dataset check); not together with `zone`.
     */
    lasts: ValueRef.optional(),
  }).refine((c) => !(c.zone === true && c.lasts !== undefined), { message: 'a toggle cannot be both a zone and timed (zone and lasts)' }),
  z.object({
    kind: z.literal('stacks'),
    id: z.string().regex(/^(item|ability|global)\.[a-z0-9_.]+$/),
    label: z.string().min(1),
    max: ValueRef,
    default: z.number().int().nonnegative(),
    /** M57 (G1): as on a toggle: the stacks last this many seconds after each cast of the ability; counted weighted by the share of time up. */
    lasts: ValueRef.optional(),
    /**
     * How the stacks build while you fight. Exactly one of `perSecond`, `secondsToMax` and `perHit`.
     * `perSecond` and `secondsToMax` are time ramps (M38). M60 (G16): `perHit` is stacks gained per bullet that hits (the engine's
     * hits per second, pellets as it counts them); `headshotBonus` is the extra stacks on a headshot, weighted by the settings'
     * headshot rate (only with `perHit`). The per-hit form is for ability conditions only (the Dataset check).
     */
    ramp: z
      .object({
        perSecond: ValueRef.optional(),
        secondsToMax: ValueRef.optional(),
        perHit: ValueRef.optional(),
        headshotBonus: ValueRef.optional(),
        cap: ValueRef,
      })
      .refine((r) => [r.perSecond, r.secondsToMax, r.perHit].filter((x) => x !== undefined).length === 1, {
        message: 'ramp needs exactly one of perSecond, secondsToMax and perHit',
      })
      .refine((r) => r.headshotBonus === undefined || r.perHit !== undefined, { message: 'ramp headshotBonus needs perHit' })
      .optional(),
  }),
  /**
   * Derived from the build input, never from user input (a share-link value is ignored).
   * On when the input's distance or target health percentage `op` the resolved threshold. Never stacks.
   */
  z.object({
    kind: z.literal('context'),
    id: z.string().regex(/^(item|ability|global)\.[a-z0-9_.]+$/),
    label: z.string().min(1),
    source: z.enum(['distance', 'targetHealthPct']),
    op: z.enum(['lt', 'lte', 'gt', 'gte']),
    threshold: ValueRef,
  }),
  /** The ability slot (1-4) a `slot_condition` modifier filter applies to. The value lives in the conditions record. */
  z.object({
    kind: z.literal('ability_slot'),
    id: z.string().regex(/^(item|ability|global)\.[a-z0-9_.]+$/),
    label: z.string().min(1),
    default: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    /** `false`: the slot may be 1-3 only (Echo Shard imbues a non-ultimate ability); a value of 4 falls back to the default. */
    allowUltimate: z.literal(false).optional(),
  }).refine((c) => c.allowUltimate !== false || c.default !== 4, { message: 'allowUltimate: false needs a default of 1-3' }),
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

export const Modifier = z
  .object({
  ...EffectCommon,
  stat: StatKey,
  /** `self` buffs the build's hero; `enemy` debuffs the target (shred, amps). */
  target: z.enum(['self', 'enemy']),
  value: ValueRef,
  scope: DamageScope,
  /**
   * Limits the modifier to one ability's damage and stats. Absent = applies as before.
   * `ultimate` = slot 4; `slot_condition` = the slot held by an `ability_slot` condition;
   * `charged` = abilities with charges (AbilityCharges above 0).
   */
  appliesTo: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('ultimate') }),
      /** Slots 1-3 (every ability except the ultimate). */
      z.object({ kind: z.literal('not_ultimate') }),
      z.object({ kind: z.literal('slot_condition'), condition: z.string().min(1) }),
      z.object({ kind: z.literal('charged') }),
    ])
    .optional(),
  /** Derived gate: active only with a headshot rate above 0, or when the build has a spirit-damage source. */
  requires: z.enum(['headshots', 'spirit_damage']).optional(),
  /**
   * Combo second cast (M31): when this modifier is active, one more cast of each matching ability is added to
   * fullComboDamage. `appliesTo` filters the abilities (absent = all). The modifier's stat and value are not used.
   */
  extraCast: z.boolean().optional(),
  /**
   * Armor Piercer (M32): chance, in percent, that a bullet ignores the target's bullet resist and uses −(sum of shred).
   * The modifier's stat and value are not used.
   */
  resistIgnoreChance: ValueRef.optional(),
  /**
   * M35, for `clip_size_flat`: the extra rounds last for one magazine per trigger (Kinetic Dash). The shown clip and
   * the first magazine include them; the sustained reload cycle does not.
   */
  magazineLimited: z.boolean().optional(),
  /**
   * M19 note: the modifier stays build-wide (shown stat, items, weapon, other abilities) but the ultimate's own resolution
   * leaves it out (Diviner's Kevlar: the buff comes after the ultimate is cast). Not combined with `appliesTo`.
   */
  exceptUltimate: z.boolean().optional(),
})
  .refine((m) => !(m.exceptUltimate === true && m.appliesTo !== undefined), {
    message: 'a modifier cannot have both exceptUltimate and appliesTo',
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
  /** Skips the target's resist and the shred against it (M28). Falloff still applies. */
  ignoresResist: z.boolean().optional(),
  /** Skips additive and multiplicative amps (M28). */
  ignoresAmps: z.boolean().optional(),
  /**
   * M51: percent bonuses on the row's own amount. Each active entry (tier reached, condition on) multiplies the row's scaled
   * amount (after spirit and other scales, before amps and mitigation) by (1 + pct / 100); entries multiply together. Where the
   * amount sits for each kind is in docs/mechanics.md M51 (not supported on `build_up`, nor on an `on_hit_proc` with
   * `amountPctOfHit`). The condition is a toggle or a context condition (the Dataset check rejects any other kind). Ability rows
   * only (the Dataset check rejects it on an item).
   */
  multipliers: z
    .array(z.object({ pct: ValueRef, condition: z.string().nullable(), minTier: z.number().int().min(0).max(3) }).strict())
    .optional(),
};

/**
 * M49: the hero cannot shoot while this row's ability runs (a channel, or a charge-up the hero is committed to). Each cast at t
 * locks the weapon for [t, t + duration) in the fight measure. On a `dot`, `true` means "for this row's own duration".
 * Ability rows only for now (the ingest validation test fails on an item profile with it): an item channel would lock on
 * every cast and never enter the fight's cast choice, which picks among abilities.
 */
const ChannelLock = z.object({ duration: ValueRef }).strict();

/**
 * How one damage component works. Every curated profile cites a wiki page.
 * Every raw prop it references is checked at ingest.
 */
export const DamageProfile = z.discriminatedUnion('kind', [
  /** One hit, or `hits` identical hits (e.g. Sleep Dagger, Napalm impact). */
  z.object({
    ...DamageCommon,
    kind: z.literal('instant'),
    amount: ValueRef,
    hits: ValueRef,
    /** M49: the hit ends a channel or charge-up of `duration` seconds during which the hero cannot shoot. */
    channel: ChannelLock.optional(),
    /**
     * M51 (AE8): the amount grows as the target loses health. At target health % ≥ `fromPct` it is `amount`, at ≤ `toPct`
     * `maxAmount`, linear in between (`fromPct` > `toPct` at every tier at zero stats, checked by the Dataset check). Target
     * health % is `input.target.currentHealthPct`. Ability rows only.
     */
    healthScaling: z.object({ maxAmount: ValueRef, fromPct: ValueRef, toPct: ValueRef }).strict().optional(),
    /**
     * M52 (AE10): the hit is `percent`% of the target's max health, current health (max × currentHealthPct / 100) or missing
     * health (`missing`, ruling S10: max × (1 − currentHealthPct / 100)) instead of
     * `amount` (then ignored; curations set it to `{ const: 0 }`); `hits` still multiplies. Amps, resist, `ignoresResist` and
     * `ignoresAmps` as on a `percent_health` row. An execute is this at 100% of current health, pure, gated by a context
     * condition on target health (M52). Ability rows only.
     */
    amountPctOfHealth: z.object({ percent: ValueRef, of: z.enum(['max', 'current', 'missing']) }).strict().optional(),
  }).refine((p) => p.healthScaling === undefined || p.amountPctOfHealth === undefined, {
    message: 'an instant cannot have both healthScaling and amountPctOfHealth',
  }),
  /** Damage per second for a duration, delivered in ticks (e.g. Afterburn burn, Flame Dash). */
  z.object({
    ...DamageCommon,
    kind: z.literal('dot'),
    dps: ValueRef,
    duration: ValueRef,
    /** Seconds between ticks; null means continuous (total = dps × duration). Tick rounding is assumption A5. */
    tickInterval: ValueRef.nullable(),
    /** Ramping DoT (M24, Alchemical Fire): tick k (from 0, first on contact) deals min(dps + k × increasePerTick, cap) × interval. */
    ramp: z.object({ increasePerTick: ValueRef, cap: ValueRef }).optional(),
    /** M42: a ground area the target can walk out of: only ticks in the first min(duration, combat.groundStaySeconds) count. */
    zone: z.literal(true).optional(),
    /** M49: a channel: the hero cannot shoot for this row's duration (`true`) or for `duration` seconds from each cast. */
    channel: z.union([z.literal(true), ChannelLock]).optional(),
  }),
  /** Fixed damage every `interval` seconds while active (e.g. Torment Pulse). */
  z.object({
    ...DamageCommon,
    kind: z.literal('pulse'),
    perPulse: ValueRef,
    interval: ValueRef,
    /** Null or absent: a passive pulse with no end (M30); perSecond = sustained = perPulse ÷ interval, one pulse per use. */
    duration: ValueRef.nullable().optional(),
    /** M42: as on `dot` (a pulse with no duration is not a ground area and ignores it). */
    zone: z.literal(true).optional(),
  }),
  /** Percentage-of-health damage (e.g. Toxic Bullets bleed). */
  z.object({
    ...DamageCommon,
    kind: z.literal('percent_health'),
    percentPerSecond: ValueRef,
    of: z.enum(['max', 'current']),
    duration: ValueRef,
    tickInterval: ValueRef.nullable(),
    /** With `of: 'current'` (M25, Decay): each tick takes the rate of the health left. Ignored with `of: 'max'`. */
    compounding: z.boolean().optional(),
    /**
     * With `of: 'current'` (M33, Tankbuster): the health base is the target's current health minus the triggering hit's
     * final damage (the % is taken after that hit lands).
     */
    afterTrigger: z.boolean().optional(),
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
    /**
     * M22: the amount is this % of the triggering hit's damage after amps, before mitigation (replaces `amount`).
     * The proc's own amps are then skipped; falloff, crit (if allowed), resist and shred apply.
     */
    amountPctOfHit: ValueRef.nullable().optional(),
    /** M22: what `amountPctOfHit` is a % of: the triggering hit after amps (default) or the hero's base bullet damage. */
    amountPctOf: z.enum(['hit', 'base_bullet']).optional(),
    /** M22: the main target takes nothing; the damage goes only to `extraTargets` (Ricochet bounces). */
    extraTargetsOnly: z.boolean().optional(),
    /** M23: `expected` (A11, the default) or `page_chain`: rate = fire rate ÷ floor(fire rate × cooldown + 1 ÷ chance). */
    rateModel: z.enum(['expected', 'page_chain']).optional(),
    /** M26: ids of other profiles on the same owner that this proc fires (a DoT, a nested hit). */
    onTrigger: z.array(z.string().min(1)).optional(),
    /** M27: for `ability_damage`, the proc fires only when one ability hit's damage reaches this threshold. */
    minTriggerDamage: ValueRef.nullable().optional(),
    /**
     * M34 (Spirit Burn): for `ability_damage` with `minTriggerDamage`, the proc fires once per combo when the SUM of the combo's
     * spirit ability damage (after amps) reaches the threshold within `windowSeconds`, instead of one hit reaching it.
     */
    accumulate: z.object({ windowSeconds: ValueRef }).strict().optional(),
    /**
     * M35 (Mercurial Magnum): per use the effect covers at most one magazine (clip after clip modifiers); sustained = that
     * magazine's bonus ÷ the item's cooldown (else charge-up). `perSecond` while firing stays per bullet.
     */
    magazineLimited: z.boolean().optional(),
    /**
     * M36 (Lightning Scroll): for `ability_damage`, the proc fires only when the build has an unlocked ability in slot 4 that
     * deals damage (the item's damage is the ultimate's). Without one it fires 0 times. With `minTriggerDamage` only slot 4's
     * hit can reach the threshold.
     */
    ultimateOnly: z.boolean().optional(),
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
    /**
     * M37 (Toxic Bullets): while you keep firing, later shots on the affected target refresh the triggered effect, so after the
     * first trigger it stays up: the row's `perSecond` is the triggered row's per-second damage (A24's cap does not apply).
     */
    refreshOnHit: z.boolean().optional(),
    /**
     * M59 (G15): the status cannot fire again on the target for this many seconds after it fires (Love Bites' per-target
     * cooldown), so the trigger rate is at most 1 ÷ cooldown. Ability rows only; not together with `refreshOnHit` (the Dataset
     * check). Null or absent: no cooldown. Ability cooldown reduction applies only through a `cooldown` scale on the prop.
     */
    cooldown: ValueRef.nullable().optional(),
  }),
]);
export type DamageProfile = z.infer<typeof DamageProfile>;
export type DamageProfileKind = DamageProfile['kind'];
