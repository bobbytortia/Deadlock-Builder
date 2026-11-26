/**
 * Zod schemas for the RAW shapes we read. Strict about the fields we use, lenient (passthrough) about the rest.
 * A validation error names the page and the zod path and fails the run.
 */
import { z } from 'zod';
import { IngestError } from '../errors.ts';

export function parseRaw<T extends z.ZodType>(title: string, schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const issues = r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
  throw new IngestError(`Raw validation failed for ${title}: ${issues}`);
}

export function parseJsonPage(title: string, body: string): unknown {
  try {
    return JSON.parse(body);
  } catch (e) {
    throw new IngestError(`${title} is not valid JSON: ${(e as Error).message}`);
  }
}

const num = z.number();
const numRecord = z.record(z.string(), z.number());

export const WeaponRaw = z
  .object({
    BulletDamage: num,
    RoundsPerSecond: num,
    ClipSize: num,
    ReloadTime: num,
    ReloadSingle: z.boolean(),
    ReloadDelay: num,
    BulletsPerShot: num.nullable().optional(),
    BulletsPerBurst: num.nullable().optional(),
    BurstInterShotInterval: num,
    AmmoConsumedPerShot: num,
    HitOnceAcrossAllBullets: z.boolean(),
    CanCrit: z.boolean(),
    BulletSpeed: num,
    FalloffStartRange: num,
    FalloffEndRange: num,
    FalloffStartScale: num,
    FalloffEndScale: num,
    FalloffBias: num,
    NameKey: z.string().optional(),
    WeaponTypes: z.array(z.string()).nullable().optional(),
    DPS: num,
    SustainedDPS: num,
    RoundsPerSecondAtMaxSpin: num.optional(),
    SpinAcceleration: num.optional(),
    SpinDeceleration: num.optional(),
  })
  .passthrough();
export type WeaponRaw = z.infer<typeof WeaponRaw>;

/** Alt fire: every field optional (missing ones fall back to the primary weapon). */
export const AltFireRaw = WeaponRaw.partial().passthrough();

export const HeroRaw = z
  .object({
    Name: z.string(),
    Id: z.number().int(),
    MaxHealth: num,
    LightMeleeDamage: num,
    HeavyMeleeDamage: num,
    CritDamageBonusPercent: num,
    CritDamageReceivedPercent: num,
    BaseWeaponDamageIncrease: num,
    WeaponPowerScale: num,
    HeroBulletLifestealEffectiveness: num,
    HeroSpiritLifestealEffectiveness: num,
    BulletResist: num.optional(),
    TechResist: num.optional(),
    LevelScaling: numRecord,
    SpiritScaling: numRecord,
    BoundAbilities: z.record(z.string(), z.object({ Key: z.string(), Name: z.string().optional() }).passthrough()),
    Weapon: WeaponRaw.extend({ AltFire: AltFireRaw.optional() }),
  })
  .passthrough();
export type HeroRaw = z.infer<typeof HeroRaw>;

/** Forms (e.g. Silver transformed) have `Id: null`. */
export const HeroFormRaw = HeroRaw.extend({ Id: z.number().int().nullable() });

export const HeroDataPage = z.record(z.string(), z.record(z.string(), z.unknown()));

export const HeroReleasesPage = z
  .object({
    heroes: z.array(z.object({ id: z.number().int(), hero: z.string(), date: z.string().optional() }).passthrough()),
  })
  .passthrough();

export const AbilityDataPage = z.record(z.string(), z.record(z.string(), z.unknown()));
export const AbilityDataEntry = z
  .object({ Key: z.string().optional(), Name: z.string(), Upgrades: z.array(z.record(z.string(), z.unknown())) })
  .passthrough();

const CardProp = z
  .object({
    Key: z.string(),
    Name: z.string().nullable().optional(),
    Type: z.string().nullable().optional(),
    UsageFlags: z.string().nullable().optional(),
  })
  .passthrough();
export type CardProp = z.infer<typeof CardProp>;

const AbilityCardSlot = z
  .object({
    Key: z.string(),
    Name: z.string(),
    DescKey: z.string().nullable().optional(),
    Upgrades: z.array(z.record(z.string(), z.unknown())).optional(),
  })
  .passthrough();
export const AbilityCardsPage = z.record(
  z.string(),
  z.record(z.string(), z.unknown()),
);
export const AbilityCardSlotRaw = AbilityCardSlot;
export const AbilityInfoRaw = z
  .object({
    Main: z.object({ Props: z.array(CardProp).optional() }).passthrough(),
    Alt: z.array(CardProp).optional(),
    DescKey: z.string().nullable().optional(),
  })
  .passthrough();
export const AbilityCardSectionEntry = CardProp.partial({ Key: true });

export const ItemDataPage = z.record(z.string(), z.record(z.string(), z.unknown()));
export const ItemRaw = z
  .object({
    Name: z.string().nullable(),
    Description: z.string().nullable().optional(),
    Cost: num.nullable(),
    Tier: num.nullable(),
    Activation: z.string().nullable(),
    Slot: z.string().nullable(),
    Components: z.array(z.string()).nullable(),
    Id: z.number().int().nullable(),
    IsDisabled: z.boolean(),
    StreetBrawl: z.boolean(),
    IsImbue: z.boolean(),
  })
  .passthrough();
export type ItemRaw = z.infer<typeof ItemRaw>;

export const ItemCardsPage = z.record(z.string(), z.record(z.string(), z.unknown()));
export const ItemInfoRaw = z
  .object({
    Type: z.enum(['Innate', 'Passive', 'Active']).nullable(),
    DescKey: z.string().nullable().optional(),
    Cooldown: num.nullable().optional(),
    Main: z.array(CardProp),
    Alt: z.array(CardProp),
  })
  .passthrough();

export const SoulUnlockPage = z.array(
  z
    .object({
      RequiredSouls: num,
      PowerIncrease: z.boolean().optional(),
      AbilityUnlocks: num.optional(),
      AbilityPoints: num.optional(),
    })
    .passthrough(),
);

const InvestmentStepRaw = z.object({ GoldThreshold: num, Bonus: num }).passthrough();
export const ItemInvestmentPage = z
  .object({
    ItemInvestments: z.object({
      Weapon: z.array(InvestmentStepRaw),
      Spirit: z.array(InvestmentStepRaw),
      Vitality: z.array(InvestmentStepRaw),
    }),
  })
  .passthrough();

export const LatestUpdatePage = z.object({
  latest_update: z.object({ month: z.string(), day: z.number().int(), year: z.number().int() }),
});
