/**
 * Normalised shop item. Built from `Data:ItemData.json` and `Data:ItemCards.json`.
 *
 * Standard mode only (user decision 2026-11-26). Ingest drops:
 * `StreetBrawl: true`, `IsDisabled: true`, unnamed entries, Tier 5 / cost 9999, and the
 * `PropertyUpgrades` (Enhanced) and `CorruptedUpgrades` (Broker) blocks. None of that reaches this schema.
 */
import { z } from 'zod';
import { ImageUrl, InternalKey, ModelStatus, PropMap } from './common.ts';
import { ConditionDef, DamageProfile, Modifier } from './effects.ts';

/** Raw Slot → shop category: Weapon → weapon, Tech → spirit, Armor → vitality. */
export const ItemSlot = z.enum(['weapon', 'spirit', 'vitality']);
export type ItemSlot = z.infer<typeof ItemSlot>;

/** Raw Activation: Passive → passive; InstantCast / Press → active; InstantCastToggle → toggle. */
export const ItemActivation = z.enum(['passive', 'active', 'toggle']);
export type ItemActivation = z.infer<typeof ItemActivation>;

/** One tooltip section from ItemCards `InfoN`, in display order. */
export const ItemSection = z.object({
  type: z.enum(['innate', 'passive', 'active']),
  description: z.string().nullable(),
  cooldown: z.number().nullable(),
  /** Prop keys shown in this section, in display order. */
  propKeys: z.array(z.string()),
});
export type ItemSection = z.infer<typeof ItemSection>;

export const Item = z.object({
  id: z.number().int().positive(), // raw Id; stable across patches; used in share URLs
  key: InternalKey, // upgrade_chain_lightning
  name: z.string().min(1), // Tesla Bullets
  slot: ItemSlot,
  tier: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  cost: z.union([z.literal(800), z.literal(1600), z.literal(3200), z.literal(6400)]),
  activation: ItemActivation,
  /** Items this one upgrades from (consumed on purchase). */
  components: z.array(InternalKey),
  isImbue: z.boolean(), // the item imbues a chosen ability
  image: ImageUrl,
  description: z.string().nullable(), // plain text, `{g:...}` placeholders resolved to values
  sections: z.array(ItemSection),
  props: PropMap,
  /** Innate stats are mapped automatically; conditional ones come from curation. */
  modifiers: z.array(Modifier),
  damage: z.array(DamageProfile),
  conditions: z.array(ConditionDef),
  modelStatus: ModelStatus,
  modelNotes: z.string().nullable(),
});
export type Item = z.infer<typeof Item>;
