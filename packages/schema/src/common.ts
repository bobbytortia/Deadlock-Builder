/**
 * Shared primitives for the normalised Deadlock dataset.
 *
 * Source of the raw shapes: deadlock.wiki `Data:*.json` pages written by Deadbot.
 * See docs/discovery.md §1 for examples of the raw data.
 */
import { z } from 'zod';

/** Lower-snake identifiers such as `hero_haze`, `ability_sleep_dagger`, `upgrade_chain_lightning`. */
export const InternalKey = z.string().regex(/^[a-z0-9_]+$/, 'internal keys are lower_snake_case');
export type InternalKey = z.infer<typeof InternalKey>;

/** ISO calendar date, e.g. `2026-11-24`. */
export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * Site-relative path to an image downloaded at ingest time (e.g. `/img/items/upgrade_chain_lightning.png`),
 * or null when the wiki has no such file; the UI then falls back to a text label.
 * Source URLs and hashes are kept in `data/images.json`, not here.
 */
export const ImageUrl = z
  .string()
  .regex(/^\/img\/(heroes|abilities|items|ui)\/[a-z0-9_.-]+\.(png|webp|jpg)$/)
  .nullable();

/**
 * Raw `Scale.Type` values found in AbilityData / ItemData (discovery §1).
 * These are kept **verbatim**. The engine decides what each one means and cites a wiki page for it.
 * Ingest must fail if it meets a value that isn't listed here.
 */
export const ScaleType = z.enum([
  'spirit', //               base + SpiritPower × coef            (Spirit Power page)
  'power_increase', //       boon scaling                        (Scaling page, "Boon scaling")
  'weapon_damage', //        weapon damage scaling                (Weapon Damage § Weapon Damage Scaling)
  'weapon_damage_increase',
  'weapon_power',
  'melee', //                melee damage scaling                 (Scaling page)
  'heavy_melee',
  'duration', //             affected by ability duration % stats
  'cooldown', //             affected by cooldown reduction stats
  'range', //                affected by ability range stats
  'radius',
  'max_charges',
  'charge_cooldown',
  'healing',
  'damage',
  'parry_cd',
]);
export type ScaleType = z.infer<typeof ScaleType>;

export const Scale = z.object({
  type: ScaleType,
  /** Coefficient. For `spirit`: added value per point of spirit power. */
  coef: z.number().finite(),
  /**
   * Raw `Multiply: true` on the Scale only (seen on some upgrade deltas). On an `add` delta such a scale multiplies the existing
   * coefficient(s) of its type instead of being appended, and the delta's value still adds (A6, gate ruling S8). A `Multiply` on
   * the whole entry is the delta's `op: 'multiply'` instead.
   */
  multiply: z.boolean(),
});
export type Scale = z.infer<typeof Scale>;

/** A value that may grow with spirit power, boons, etc. A plain raw number becomes `{ base: n, scales: [] }`. */
export const ScaledValue = z.object({
  base: z.number().finite(),
  scales: z.array(Scale),
});
export type ScaledValue = z.infer<typeof ScaledValue>;

/**
 * Unit of a property, decided by ingest from the card `Type`, the key name and the raw value
 * (e.g. a `"8m"` string means metres).
 * `unknown` is allowed but data-qa must report every occurrence.
 */
export const Unit = z.enum([
  'flat', //          plain amount (damage, health, spirit power)
  'percent', //       stored as a percentage number: 25 means 25%, never 0.25
  'seconds',
  'meters',
  'meters_per_second',
  'per_second', //    rate such as DPS or regen
  'count', //         stacks, charges, bullets, targets
  'multiplier', //    unitless factor where 1 means unchanged
  'unknown',
]);
export type Unit = z.infer<typeof Unit>;

/** One normalised property of an ability or item. */
export const Prop = z.object({
  key: z.string().min(1), // raw key, e.g. `DamagePerChain`
  value: ScaledValue,
  unit: Unit,
  /** Human label taken from AbilityCards / ItemCards when shown on the tooltip, otherwise null. */
  label: z.string().nullable(),
  /** Card semantic type, verbatim (`tech_damage`, `bullet_damage`, `duration`, `bullet_armor_down`...). */
  cardType: z.string().nullable(),
  /** True when the card marks it `UsageFlags: ConditionallyApplied` / `ConditionallyEnemyApplied`. */
  conditional: z.boolean(),
});
export type Prop = z.infer<typeof Prop>;

export const PropMap = z.record(z.string(), Prop);
export type PropMap = z.infer<typeof PropMap>;

/** Damage categories, as defined on the Damage Resistance page. */
export const DamageType = z.enum(['bullet', 'spirit', 'melee', 'pure']);
export type DamageType = z.infer<typeof DamageType>;

/** Which damage a modifier affects. `weapon` = bullet + melee, because bullet resist covers all weapon damage. */
export const DamageScope = z.enum(['all', 'weapon', 'bullet', 'spirit', 'melee']);
export type DamageScope = z.infer<typeof DamageScope>;

/**
 * Points at a number. `prop` resolves against the owning ability or item's props (after upgrades
 * and scaling); `const` is a literal. Ingest checks that every `prop` reference exists, so when a
 * patch renames a key, ingest fails loudly.
 */
/** `negate: true` resolves to −(the resolved value): for a prop the data stores with the opposite sign (Spellslinger's reload). */
export const PropRef = z.object({ prop: z.string().min(1), negate: z.literal(true).optional() }).strict();
export type PropRef = z.infer<typeof PropRef>;
export const ConstRef = z.object({ const: z.number().finite() }).strict();
export type ConstRef = z.infer<typeof ConstRef>;
/**
 * M50: the product of two or more prop or const refs (no nesting), e.g. damage per bullet × bullets. Each factor resolves as a
 * ref of its own (upgrades, scaling, `negate`); approximate and assumptions are the union. Ability effects only: the Dataset
 * check rejects it anywhere in an item (the optimiser bound's item preconditions, M40.1, assume affine item values).
 */
export const ProductRef = z.object({ product: z.array(z.union([PropRef, ConstRef])).min(2) }).strict();
export type ProductRef = z.infer<typeof ProductRef>;
export const ValueRef = z.union([PropRef, ConstRef, ProductRef]);
export type ValueRef = z.infer<typeof ValueRef>;

/** How fully the engine understands an ability or item. Drives the UI's "approximate" badge. */
export const ModelStatus = z.enum([
  'curated', //       hand-written profile; every formula cited
  'auto', //          classified automatically from card prop types; shown as approximate
  'unmodelled', //    has damage-looking props we can't interpret; values listed, no totals
  'no_damage', //     has no damage component (pure utility or defensive)
]);
export type ModelStatus = z.infer<typeof ModelStatus>;
