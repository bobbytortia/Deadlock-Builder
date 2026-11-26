/**
 * Normalised hero. Built from `Data:HeroData.json` (stats) and `Data:HeroReleases.json` (roster).
 * Roster rule (user decision 2026-11-26): a hero is included only if HeroReleases gives it a
 * release `date`. HeroData's `InDevelopment` flag is stale and ignored.
 */
import { z } from 'zod';
import { ImageUrl, InternalKey, IsoDate } from './common.ts';

/** Linear falloff (Falloff Range page). Distances in metres. */
export const Falloff = z.object({
  startRange: z.number().nonnegative(),
  endRange: z.number().nonnegative(),
  startScale: z.number().min(0).max(1),
  endScale: z.number().min(0).max(1),
  /** Raw `FalloffBias`. The wiki describes falloff as linear; engine ignores it (assumption A3). */
  bias: z.number(),
});
export type Falloff = z.infer<typeof Falloff>;

export const Weapon = z.object({
  nameKey: z.string(), // e.g. citadel_weapon_haze_set
  bulletDamage: z.number().nonnegative(), // per bullet/pellet, at 0 boons
  roundsPerSecond: z.number().positive(),
  clipSize: z.number().int().nonnegative(),
  reloadTime: z.number().nonnegative(), // seconds; per bullet when reloadSingle
  reloadSingle: z.boolean(),
  reloadDelay: z.number().nonnegative(),
  bulletsPerShot: z.number().int().positive(), // pellets
  bulletsPerBurst: z.number().int().positive(),
  burstInterShotInterval: z.number().nonnegative(),
  ammoPerShot: z.number().int().nonnegative(),
  /** Drifter-style weapons: same damage however many pellets hit (Weapon Damage § Spreadshots). */
  hitOnceAcrossAllBullets: z.boolean(),
  canCrit: z.boolean(),
  bulletSpeed: z.number().nonnegative(), // m/s
  /**
   * Spin-up weapons (McGinnis, Victor): raw `RoundsPerSecondAtMaxSpin`, `SpinAcceleration`, `SpinDeceleration`.
   * null for normal weapons. Deadbot's oracle DPS uses the max-spin rate (M4).
   */
  spin: z
    .object({
      roundsPerSecondAtMaxSpin: z.number().positive(),
      acceleration: z.number().nonnegative(),
      deceleration: z.number().nonnegative(),
    })
    .nullable(),
  falloff: Falloff,
  weaponTypes: z.array(z.string()),
  /**
   * Precomputed by Deadbot. These are the engine's regression oracle: with no items and 0 boons,
   * engine weapon DPS must match these values.
   */
  oracle: z.object({ dps: z.number(), sustainedDps: z.number() }),
});
export type Weapon = z.infer<typeof Weapon>;

/** Gains per boon from `LevelScaling` (Boon page; linear per Module:LevelTables). Missing keys become 0. */
export const PerBoon = z.object({
  bulletDamage: z.number(),
  bulletDamageAltFire: z.number(),
  maxHealth: z.number(),
  spiritPower: z.number(), // raw TechPower
  lightMelee: z.number(),
  heavyMelee: z.number(),
  bulletResist: z.number(), // percent points
  spiritResist: z.number(), // percent points (raw TechResist)
  attackRange: z.number(), // raw BonusAttackRange
  /** Oracle: Deadbot's DPS gain per boon. */
  oracleDps: z.number(),
  oracleSustainedDps: z.number(),
});
export type PerBoon = z.infer<typeof PerBoon>;

/**
 * Hero stats that scale with spirit power (raw `SpiritScaling`), as added per point of spirit power.
 * Example: Baba `TechResist: 0.05`. Missing keys become 0.
 */
export const HeroSpiritScaling = z.object({
  bulletDamage: z.number(),
  roundsPerSecond: z.number(),
  fireRatePct: z.number(), // raw FireRate
  clipSize: z.number(),
  bulletResist: z.number(),
  spiritResist: z.number(),
  heavyMelee: z.number(),
  maxMoveSpeed: z.number(),
  sprintSpeed: z.number(),
  baseHealthRegen: z.number(),
  oracleDps: z.number(),
  oracleSustainedDps: z.number(),
});
export type HeroSpiritScaling = z.infer<typeof HeroSpiritScaling>;

export const HeroBase = z.object({
  maxHealth: z.number().positive(),
  lightMelee: z.number().nonnegative(),
  heavyMelee: z.number().nonnegative(),
  bulletResist: z.number(), // percent; can be negative
  spiritResist: z.number(),
  /** Raw CritDamageBonusPercent, e.g. Violet −20. Feeds `Crit Bonus Scale` (Weapon Damage § Crit Multiplier). */
  critDamageBonusPct: z.number(),
  /** Raw CritDamageReceivedPercent: crit reduction this hero takes when used as a target. */
  critDamageReceivedPct: z.number(),
  /** Raw BaseWeaponDamageIncrease. */
  baseWeaponDamageIncrease: z.number(),
  /** Raw WeaponPowerScale. */
  weaponPowerScale: z.number(),
  bulletLifestealEffectiveness: z.number(),
  spiritLifestealEffectiveness: z.number(),
});
export type HeroBase = z.infer<typeof HeroBase>;

/** An alternate body the hero turns into, e.g. Silver (Transformed) during her ultimate. */
export const HeroForm = z.object({
  key: InternalKey, // e.g. hero_werewolf_transformed
  name: z.string(),
  activatedByAbility: InternalKey,
  base: HeroBase,
  perBoon: PerBoon,
  weapon: Weapon,
});
export type HeroForm = z.infer<typeof HeroForm>;

export const Hero = z.object({
  id: z.number().int().positive(), // stable across patches; used in share URLs
  key: InternalKey, // hero_haze
  name: z.string().min(1), // Haze
  releaseDate: IsoDate,
  images: z.object({ card: ImageUrl, icon: ImageUrl }),
  base: HeroBase,
  perBoon: PerBoon,
  spiritScaling: HeroSpiritScaling,
  weapon: Weapon,
  /** Shiv, Viscous, Yamato... have an `AltFire` block in the weapon data. */
  altFire: Weapon.nullable(),
  /** Ability keys in slot order 1–4. Slot 4 is the ultimate. */
  abilityKeys: z.tuple([InternalKey, InternalKey, InternalKey, InternalKey]),
  forms: z.array(HeroForm),
});
export type Hero = z.infer<typeof Hero>;
