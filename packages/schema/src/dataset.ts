/**
 * The single file the web app reads at build time: `data/dataset.json`.
 * Ingest writes it, validates it with `Dataset.parse`, and fails on any error.
 */
import { z } from 'zod';
import { Ability } from './ability.ts';
import { ConditionDef } from './effects.ts';
import { IsoDate } from './common.ts';
import { Hero } from './hero.ts';
import { Item } from './item.ts';

export const SCHEMA_VERSION = 1 as const;

export const WikiPageRev = z.object({
  title: z.string(),
  revid: z.number().int().positive(),
  timestamp: z.iso.datetime(),
  /** Parsed from a Deadbot edit summary such as `Deadbot v1.20.0-6866` → 6866; null for human edits. */
  deadbotBuild: z.number().int().positive().nullable(),
});
export type WikiPageRev = z.infer<typeof WikiPageRev>;

export const DatasetMeta = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  source: z.literal('https://deadlock.wiki'),
  licence: z.literal('CC BY-NC-SA 4.0'),
  /** From `Data:LatestUpdate.json`. */
  gameUpdate: IsoDate,
  pulledAt: z.iso.datetime(),
  /** Every wiki page read, both data pages and cited mechanics pages. */
  wikiPages: z.array(WikiPageRev),
  /** True when data pages come from different Deadbot builds (warn and continue; user decision). */
  mixedBuilds: z.boolean(),
  crosscheck: z.object({
    ran: z.boolean(),
    apiClientVersion: z.number().int().nullable(),
    damageMismatches: z.number().int().nonnegative(), // must be 0 or ingest fails
    otherMismatches: z.number().int().nonnegative(),
  }),
});
export type DatasetMeta = z.infer<typeof DatasetMeta>;

/** Level thresholds from `Data:SoulUnlockData.json` (Boon page). Index = level 0..35. */
export const Level = z.object({
  level: z.number().int().min(0),
  souls: z.number().int().nonnegative(),
  /** Number of boons gained up to and including this level. */
  boons: z.number().int().nonnegative(),
  abilityUnlocks: z.number().int().nonnegative(), // cumulative
  abilityPoints: z.number().int().nonnegative(), // cumulative
});
export type Level = z.infer<typeof Level>;

/**
 * `Data:ItemInvestmentData.json`. `bonus` is the **cumulative** total once spend ≥ threshold
 * (Module:ItemInvestmentTable). Units: weapon = weapon damage %, spirit = flat spirit power,
 * vitality = max health %.
 */
export const InvestmentStep = z.object({ threshold: z.number().int().positive(), bonus: z.number() });
export const Investment = z.object({
  weapon: z.array(InvestmentStep).min(1),
  spirit: z.array(InvestmentStep).min(1),
  vitality: z.array(InvestmentStep).min(1),
});
export type Investment = z.infer<typeof Investment>;

export const Dataset = z
  .object({
    meta: DatasetMeta,
    heroes: z.array(Hero).min(1),
    abilities: z.array(Ability).min(1),
    items: z.array(Item).min(1),
    levels: z.array(Level).min(1),
    investment: Investment,
    /** Shared conditions such as `global.target_parried`. Owner-specific ones live on their ability or item. */
    globalConditions: z.array(ConditionDef),
  })
  .superRefine((d, ctx) => {
    // Referential integrity. A broken link means a patch changed structure, so fail loudly.
    const abilityKeys = new Set(d.abilities.map((a) => a.key));
    const itemKeys = new Set(d.items.map((i) => i.key));
    const unique = (label: string, keys: Array<string | number>) => {
      const seen = new Set<string | number>();
      for (const k of keys) {
        if (seen.has(k)) ctx.addIssue({ code: 'custom', message: `duplicate ${label}: ${k}` });
        seen.add(k);
      }
    };
    unique('hero id', d.heroes.map((h) => h.id));
    unique('hero key', d.heroes.map((h) => h.key));
    unique('item id', d.items.map((i) => i.id));
    unique('item key', d.items.map((i) => i.key));
    unique('ability key', d.abilities.map((a) => a.key));
    unique('ability id', d.abilities.flatMap((a) => (a.id === null ? [] : [a.id])));
    for (const h of d.heroes) {
      for (const k of h.abilityKeys) {
        if (!abilityKeys.has(k)) ctx.addIssue({ code: 'custom', message: `hero ${h.key} → missing ability ${k}` });
      }
    }
    for (const i of d.items) {
      for (const c of i.components) {
        if (!itemKeys.has(c)) ctx.addIssue({ code: 'custom', message: `item ${i.key} → missing component ${c}` });
      }
    }
    // Every effect's `prop` reference must exist on its owner (base props or any upgrade delta).
    const checkRefs = (
      owner: string,
      props: Set<string>,
      effects: Array<Record<string, unknown>>,
    ) => {
      const walk = (id: string, field: string, v: unknown): void => {
        if (!v || typeof v !== 'object') return;
        if ('prop' in v && typeof v.prop === 'string') {
          if (!props.has(v.prop)) ctx.addIssue({ code: 'custom', message: `${owner} effect ${id}.${field} → unknown prop ${v.prop}` });
          return;
        }
        // nested refs: ramp, accumulate, healthScaling, amountPctOfHealth, and inside arrays: a product's factors (M50), multipliers (M51)
        if (Array.isArray(v)) { v.forEach((x, i) => walk(id, `${field}[${i}]`, x)); return; }
        for (const [k, x] of Object.entries(v)) walk(id, `${field}.${k}`, x);
      };
      for (const e of effects) {
        for (const [field, v] of Object.entries(e)) walk(String(e.id), field, v);
      }
    };
    const globalConds = new Set(d.globalConditions.map((c) => c.id));
    // Conditions referenced by effects must be defined on the owner or globally.
    // Build-up profiles must point at a damage profile on the same owner.
    const checkOwner = (
      owner: string,
      conditions: Array<{ id: string }>,
      damage: Dataset['abilities'][number]['damage'],
      modifiers: Array<{ id: string; condition: string | null; appliesTo?: { kind: string; condition?: string } }>,
    ) => {
      const conds = new Set([...globalConds, ...conditions.map((c) => c.id)]);
      const ids = damage.map((p) => p.id).concat(modifiers.map((m) => m.id));
      unique(`effect id on ${owner}`, ids);
      for (const e of [...damage, ...modifiers]) {
        if (e.condition !== null && !conds.has(e.condition)) {
          ctx.addIssue({ code: 'custom', message: `${owner} effect ${e.id} → undefined condition ${e.condition}` });
        }
      }
      // M51: a multiplier's condition is defined, and is a toggle or context condition (a stack count has no meaning as a
      // percent bonus); build_up rows take none (their amount is a meter fill, not damage)
      const kindOf = new Map<string, string>([...d.globalConditions, ...(conditions as Array<{ id: string; kind?: string }>)].map((c) => [c.id, c.kind ?? '']));
      for (const p of damage) {
        if (p.multipliers === undefined) continue;
        if (p.kind === 'build_up') ctx.addIssue({ code: 'custom', message: `${owner} effect ${p.id}: multipliers are not supported on a build_up (M51)` });
        for (const m of p.multipliers) {
          if (m.condition === null) continue;
          if (!conds.has(m.condition)) ctx.addIssue({ code: 'custom', message: `${owner} effect ${p.id} multiplier → undefined condition ${m.condition}` });
          else if (kindOf.get(m.condition) === 'stacks') ctx.addIssue({ code: 'custom', message: `${owner} effect ${p.id}: multiplier condition ${m.condition} is a stacks condition (toggle or context only, M51)` });
        }
      }
      for (const m of modifiers) {
        const c = m.appliesTo?.kind === 'slot_condition' ? m.appliesTo.condition : undefined;
        if (c !== undefined && !conds.has(c)) {
          ctx.addIssue({ code: 'custom', message: `${owner} effect ${m.id} → undefined appliesTo condition ${c}` });
        }
      }
      const damageIds = new Set(damage.map((p) => p.id));
      for (const p of damage) {
        if (p.kind === 'build_up' && !damageIds.has(p.onTrigger)) {
          ctx.addIssue({ code: 'custom', message: `${owner} build_up ${p.id} → missing onTrigger ${p.onTrigger}` });
        }
      }
    };
    for (const a of d.abilities) {
      const keys = new Set([...Object.keys(a.props), ...a.upgrades.flatMap((u) => Object.keys(u.deltas))]);
      checkRefs(a.key, keys, [...a.damage, ...a.modifiers]);
      checkOwner(a.key, a.conditions, a.damage, a.modifiers);
    }
    // M50–M52 forms are for ability rows only: the optimiser bound's item preconditions (M40.1) assume affine item values
    const hasProduct = (v: unknown): boolean =>
      v !== null && typeof v === 'object' && (Array.isArray(v) ? v.some(hasProduct) : 'product' in v || Object.values(v).some(hasProduct));
    for (const i of d.items) {
      checkRefs(i.key, new Set(Object.keys(i.props)), [...i.damage, ...i.modifiers]);
      checkOwner(i.key, i.conditions, i.damage, i.modifiers);
      const onlyAbility = (what: string, e: { id: string }) =>
        ctx.addIssue({ code: 'custom', message: `${i.key} effect ${e.id}: ${what} is allowed on ability rows only (M50–M52)` });
      for (const e of [...i.damage, ...i.modifiers, ...i.conditions]) if (hasProduct(e)) onlyAbility('product', e);
      for (const p of i.damage) {
        if (p.multipliers !== undefined) onlyAbility('multipliers', p);
        if (p.kind === 'instant' && p.healthScaling !== undefined) onlyAbility('healthScaling', p);
        if (p.kind === 'instant' && p.amountPctOfHealth !== undefined) onlyAbility('amountPctOfHealth', p);
      }
    }
    if (d.levels.some((l, idx) => l.level !== idx)) {
      ctx.addIssue({ code: 'custom', message: 'levels must be ordered 0..N without gaps' });
    }
  });
export type Dataset = z.infer<typeof Dataset>;
