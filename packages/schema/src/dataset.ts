/**
 * The single file the web app reads at build time: `data/dataset.json`.
 * Ingest writes it, validates it with `Dataset.parse`, and fails on any error.
 */
import { z } from 'zod';
import { Ability } from './ability.ts';
import { ConditionDef } from './effects.ts';
import { IsoDate, type ValueRef } from './common.ts';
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
      // percent bonus, and an ability_slot value would read as always on); build_up rows take none (their amount is a meter
      // fill, not damage); an on_hit_proc with amountPctOfHit takes none (on an ability there is no triggering hit, so the
      // amount is always 0)
      const kindOf = new Map<string, string>([...d.globalConditions, ...(conditions as Array<{ id: string; kind?: string }>)].map((c) => [c.id, c.kind ?? '']));
      for (const p of damage) {
        if (p.multipliers === undefined) continue;
        if (p.kind === 'build_up') ctx.addIssue({ code: 'custom', message: `${owner} effect ${p.id}: multipliers are not supported on a build_up (M51)` });
        if (p.kind === 'on_hit_proc' && p.amountPctOfHit != null) {
          ctx.addIssue({ code: 'custom', message: `${owner} effect ${p.id}: multipliers cannot be combined with amountPctOfHit (M51)` });
        }
        for (const m of p.multipliers) {
          if (m.condition === null) continue;
          const kind = kindOf.get(m.condition);
          if (!conds.has(m.condition)) ctx.addIssue({ code: 'custom', message: `${owner} effect ${p.id} multiplier → undefined condition ${m.condition}` });
          else if (kind !== 'toggle' && kind !== 'context') ctx.addIssue({ code: 'custom', message: `${owner} effect ${p.id}: multiplier condition ${m.condition} is a ${kind} condition (toggle or context only, M51)` });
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
    // A ref's value at an upgrade tier with zero stats: the base after the tier's deltas (A6, as the engine's
    // applyUpgradeDelta: 'add' adds, 'multiply' multiplies), scales left out; a product multiplies its factors (M50).
    const atTier = (a: Dataset['abilities'][number], ref: ValueRef, tier: number): number => {
      if ('const' in ref) return ref.const;
      if ('product' in ref) return ref.product.reduce((acc, f) => acc * atTier(a, f, tier), 1);
      let v = a.props[ref.prop]?.value.base ?? 0;
      for (let t = 0; t < tier; t++) {
        const dl = a.upgrades[t]?.deltas[ref.prop];
        if (dl) v = dl.op === 'add' ? v + dl.value : v * dl.value;
      }
      return ref.negate === true ? -v : v;
    };
    for (const a of d.abilities) {
      const keys = new Set([...Object.keys(a.props), ...a.upgrades.flatMap((u) => Object.keys(u.deltas))]);
      checkRefs(a.key, keys, [...a.damage, ...a.modifiers]);
      checkOwner(a.key, a.conditions, a.damage, a.modifiers);
      // M51: healthScaling's thresholds are fixed fields with fromPct > toPct at every tier (the linear part divides by the gap)
      for (const p of a.damage) {
        if (p.kind !== 'instant' || p.healthScaling === undefined) continue;
        for (let t = 0; t <= 3; t++) {
          const from = atTier(a, p.healthScaling.fromPct, t);
          const to = atTier(a, p.healthScaling.toPct, t);
          if (!(from > to)) ctx.addIssue({ code: 'custom', message: `${a.key} effect ${p.id}: healthScaling fromPct ${from} must be above toPct ${to} at tier ${t} (M51)` });
        }
      }
    }
    // M57 (G1): timed conditions (`lasts`). Ability conditions only; the effects they gate are limited to what the engine can weight by
    // a share of time (modifier values, bullet-triggered rows), and may not move the windows they depend on.
    const noLasts = (id: string, c: unknown): void => {
      if (c !== null && typeof c === 'object' && 'lasts' in c && (c as { lasts?: unknown }).lasts !== undefined) {
        ctx.addIssue({ code: 'custom', message: `${id}: lasts is for ability conditions only (M57)` });
      }
    };
    for (const c of d.globalConditions) noLasts(c.id, c);
    for (const i of d.items) for (const c of i.conditions) noLasts(c.id, c);
    const WINDOW_STATS = new Set(['ability_cooldown_pct', 'ability_duration_pct', 'ability_charges', 'item_cooldown_pct']);
    const spiritScaled = (a: Dataset['abilities'][number], key: string): boolean =>
      (a.props[key]?.value.scales ?? []).some((s) => s.type === 'spirit' && s.coef !== 0) ||
      a.upgrades.some((u) => (u.deltas[key]?.scales ?? []).some((s) => s.type === 'spirit' && s.coef !== 0));
    const refProps = (v: unknown): string[] =>
      v === null || typeof v !== 'object' ? [] : Array.isArray(v) ? v.flatMap(refProps) : 'prop' in v && typeof (v as { prop: unknown }).prop === 'string' ? [(v as { prop: string }).prop] : Object.values(v).flatMap(refProps);
    const timedOf = new Map<string, Set<string>>(); // ability key -> its timed condition ids
    for (const a of d.abilities) {
      const timed = a.conditions.flatMap((c) => ((c.kind === 'toggle' || c.kind === 'stacks') && c.lasts !== undefined ? [c] : []));
      timedOf.set(a.key, new Set(timed.map((c) => c.id)));
      if (timed.length === 0) continue;
      const keys = new Set([...Object.keys(a.props), ...a.upgrades.flatMap((u) => Object.keys(u.deltas))]);
      checkRefs(a.key, keys, timed.map((c) => ({ id: c.id, lasts: c.lasts })));
      const ids = new Set(timed.map((c) => c.id));
      for (const m of a.modifiers) {
        if (m.condition === null || !ids.has(m.condition)) continue;
        if (WINDOW_STATS.has(m.stat)) ctx.addIssue({ code: 'custom', message: `${a.key} effect ${m.id}: a modifier gated by timed condition ${m.condition} gives ${m.stat}, which would move its own window (M57)` });
        if (m.extraCast === true) ctx.addIssue({ code: 'custom', message: `${a.key} effect ${m.id}: a modifier gated by timed condition ${m.condition} is an extra cast (M57)` });
        if (m.resistIgnoreChance !== undefined) ctx.addIssue({ code: 'custom', message: `${a.key} effect ${m.id}: a modifier gated by timed condition ${m.condition} carries a resist-ignore chance, which a share of time does not weight (M57)` });
      }
      for (const p of a.damage) {
        const bullet = p.kind === 'build_up' || (p.kind === 'on_hit_proc' && (p.trigger === 'bullet' || p.trigger === 'headshot'));
        if (p.condition !== null && ids.has(p.condition) && !bullet) {
          ctx.addIssue({ code: 'custom', message: `${a.key} effect ${p.id}: timed condition ${p.condition} may gate modifiers and bullet-triggered rows only (M57)` });
        }
        for (const m of p.multipliers ?? []) {
          if (m.condition !== null && ids.has(m.condition)) ctx.addIssue({ code: 'custom', message: `${a.key} effect ${p.id}: multiplier condition ${m.condition} is a timed condition; a timed condition may gate modifiers and bullet-triggered rows only (M57)` });
        }
        if ('channel' in p && p.channel !== undefined) ctx.addIssue({ code: 'custom', message: `${a.key} effect ${p.id}: an ability with a timed condition cannot own a channel row (the fight's cast choice, M49, would have to follow its windows; M57)` });
      }
    }
    // M58: an ability's bullet-triggered row has no triggering hit to take a percentage of
    for (const a of d.abilities) {
      for (const p of a.damage) {
        if (p.kind === 'on_hit_proc' && (p.trigger === 'bullet' || p.trigger === 'headshot') && p.amountPctOfHit != null && p.multipliers === undefined) {
          ctx.addIssue({ code: 'custom', message: `${a.key} effect ${p.id}: amountPctOfHit is not supported on an ability's bullet-triggered row (M58)` });
        }
      }
    }
    // M59 (G15): a build-up's per-target cooldown is an ability row's; not with refreshOnHit (a refreshing meter has no re-trigger to
    // space); not gated by a timed condition (the fight spaces the triggers on the firing clock, which a window would have to cut)
    for (const a of d.abilities) {
      for (const p of a.damage) {
        if (p.kind !== 'build_up' || p.cooldown == null) continue;
        if (p.refreshOnHit === true) ctx.addIssue({ code: 'custom', message: `${a.key} effect ${p.id}: a build-up cooldown cannot be combined with refreshOnHit (M59)` });
        if (p.condition !== null && timedOf.get(a.key)?.has(p.condition) === true) {
          ctx.addIssue({ code: 'custom', message: `${a.key} effect ${p.id}: a build-up with a cooldown cannot be gated by timed condition ${p.condition} (M59)` });
        }
      }
    }
    for (const i of d.items) {
      for (const p of i.damage) {
        if (p.kind === 'build_up' && p.cooldown != null) ctx.addIssue({ code: 'custom', message: `${i.key} effect ${p.id}: a build-up cooldown is allowed on ability rows only (M59)` });
      }
    }
    // M60 (G16): a per-hit ramp (stacks per bullet that hits) is an ability condition's. A modifier it gates may not move the hit
    // rate the ramp is built from: fire rate, clip, reload, and spirit power (a hero's rounds per second can scale with it, A8)
    const perHitRamp = (c: ConditionDef): boolean => c.kind === 'stacks' && c.ramp !== undefined && c.ramp.perHit !== undefined;
    for (const c of [...d.globalConditions, ...d.items.flatMap((i) => i.conditions)]) {
      if (perHitRamp(c)) ctx.addIssue({ code: 'custom', message: `${c.id}: a per-hit ramp is for ability conditions only (M60)` });
    }
    const HIT_RATE_STATS = new Set(['fire_rate_pct', 'clip_size_pct', 'clip_size_flat', 'reload_time_pct', 'spirit_power', 'spirit_power_pct']);
    for (const a of d.abilities) {
      const perHit = a.conditions.flatMap((c) => (c.kind === 'stacks' && c.ramp !== undefined && c.ramp.perHit !== undefined ? [c] : []));
      if (perHit.length === 0) continue;
      const keys = new Set([...Object.keys(a.props), ...a.upgrades.flatMap((u) => Object.keys(u.deltas))]);
      checkRefs(a.key, keys, perHit.map((c) => ({ id: c.id, perHit: c.ramp!.perHit, headshotBonus: c.ramp!.headshotBonus, cap: c.ramp!.cap })));
      const ids = new Set(perHit.map((c) => c.id));
      for (const m of a.modifiers) {
        if (m.condition !== null && ids.has(m.condition) && HIT_RATE_STATS.has(m.stat)) {
          ctx.addIssue({ code: 'custom', message: `${a.key} effect ${m.id}: a modifier gated by per-hit ramp ${m.condition} gives ${m.stat}, which feeds the hit rate the stacks are built from (M60)` });
        }
      }
    }
    // M57: a timed buff that gives spirit power moves spirit power, which moves a window or cooldown that scales with it: circular
    for (const h of d.heroes) {
      const own = d.abilities.filter((a) => h.abilityKeys.includes(a.key));
      const timedSp = own.flatMap((a) => a.modifiers.filter((m) => m.condition !== null && timedOf.get(a.key)?.has(m.condition) === true && (m.stat === 'spirit_power' || m.stat === 'spirit_power_pct')).map((m) => `${a.key}.${m.id}`));
      if (timedSp.length === 0) continue;
      const scaled = own.flatMap((a) => {
        const lastsProps = a.conditions.flatMap((c) => ((c.kind === 'toggle' || c.kind === 'stacks') && c.lasts !== undefined ? refProps(c.lasts) : []));
        return [...new Set([...lastsProps, 'AbilityCooldown', 'AbilityCooldownBetweenCharge'])].filter((k) => spiritScaled(a, k)).map((k) => `${a.key}.${k}`);
      });
      if (scaled.length > 0) ctx.addIssue({ code: 'custom', message: `hero ${h.key}: a timed spirit power buff (${timedSp.join(', ')}) and a window or cooldown that scales with spirit power (${scaled.join(', ')}) are circular (M57)` });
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
