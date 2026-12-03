/**
 * Normalised ability. Built from `Data:AbilityData.json` (values and upgrades) and
 * `Data:AbilityCards.json` (labels, card prop types, displayed props), plus curation.
 */
import { z } from 'zod';
import { ImageUrl, InternalKey, ModelStatus, PropMap, Scale } from './common.ts';
import { ConditionDef, DamageProfile, Modifier } from './effects.ts';

/**
 * One raw upgrade entry, normalised. Raw numbers become `add`. Raw `{Value, Scale}` objects add
 * `value` to the base and append `scales`. Raw `Multiply: true` becomes `multiply`.
 * (Upgrade semantics are assumption A6.)
 */
export const UpgradeDelta = z.object({
  op: z.enum(['add', 'multiply']),
  value: z.number().finite(),
  scales: z.array(Scale),
});
export type UpgradeDelta = z.infer<typeof UpgradeDelta>;

export const AbilityUpgradeTier = z.object({
  tier: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  /** Ability-point cost of this tier: 1, 2, 5 (Boon page § Ability Points). */
  cost: z.union([z.literal(1), z.literal(2), z.literal(5)]),
  /** Keyed by prop key. A key may be new (not present in base props), e.g. Fixation T1 `ProcDamage`. */
  deltas: z.record(z.string(), UpgradeDelta),
  description: z.string().nullable(),
});
export type AbilityUpgradeTier = z.infer<typeof AbilityUpgradeTier>;

export const Ability = z.object({
  /** Numeric ability id used by community builds. Null until the ingest fills it in. */
  id: z.number().int().positive().nullable().default(null),
  key: InternalKey, // ability_sleep_dagger
  name: z.string().min(1),
  heroKey: InternalKey,
  slot: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  isUltimate: z.boolean(), // slot 4
  image: ImageUrl,
  description: z.string().nullable(), // plain text, markup stripped
  /** All numeric props at tier 0, keyed by raw key. Includes AbilityCooldown, AbilityDuration, etc. */
  props: PropMap,
  upgrades: z.tuple([AbilityUpgradeTier, AbilityUpgradeTier, AbilityUpgradeTier]),
  damage: z.array(DamageProfile),
  modifiers: z.array(Modifier),
  conditions: z.array(ConditionDef),
  modelStatus: ModelStatus,
  /** Free text from curation explaining what isn't modelled, shown in the UI tooltip. */
  modelNotes: z.string().nullable(),
  /**
   * M53 (gate ruling S17): `false` when the ability's charges do not stack on one target (the page does not say several casts
   * can hit the same target at once), so it casts once per cooldown like an uncharged ability. Absent: charges count (M53).
   * Set only by a curation.
   */
  chargesStack: z.literal(false).optional(),
});
export type Ability = z.infer<typeof Ability>;
