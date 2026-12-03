/**
 * M40: the phase-2 upper bound. For a partial build P (locks included) and the candidates R that may still join it, `bound`
 * returns a number U with U ≥ measure(C) for every search-feasible completion C ⊇ P with C ∖ P ⊆ R. The argument is written
 * step by step in docs/mechanics.md M40; the comments here name the step they implement (M40.1 … M40.9).
 *
 * Shape (spec 5.3): every item's stat effects become additive "ingredients" (M40.2); each ingredient gets its own optimistic
 * fractional-knapsack maximum over R under the remaining souls and slots (M40.3); the engine then scores one optimistic build
 * in a transformed dataset D⁺ (M40.4) whose stats are those maxima (synthetic "booster" items) and whose items keep only their
 * damage rows. The rows are combined by measure-specific envelopes that are monotone in every ingredient (M40.6–M40.8), the
 * ability tiers are relaxed (M40.5), and the item rows of R join through a second knapsack (M40.9). An ability's stat modifiers are
 * ingredients too (M56): per ability and ingredient the best reachable tier, summed over the abilities, added at every node; D⁺
 * strips them from the abilities so the boosters carry them once.
 */
import { abilityCastTimes, applyUpgradeDelta, computeTierVariants, deliveryOf, deliveryWeight, effectiveHp, isBulletTriggered } from '@dbm/engine';
import type { BuildInput, BuildInputDraft, BuildReport, ConditionDef, DamageProfile, DamageSourceResult, Dataset, MeasureSpec, Modifier, ScaledValue, StatKey, ValueRef } from '@dbm/schema';
import type { Problem } from './types.ts';

type Item = Dataset['items'][number];
type Ability = Dataset['abilities'][number];
type Abilities = BuildInput['abilities'];
type Tier = 0 | 1 | 2 | 3;
type Scope = Modifier['scope'];
type AppliesTo = Modifier['appliesTo'];
type Proc = Extract<DamageProfile, { kind: 'on_hit_proc' }>;

/**
 * Enemy-side stats: only `target: 'enemy'` modifiers on these reach the engine. The engine's ENEMY_STATS less its two
 * enemy-output stats (`enemy_weapon_damage_pct`, `enemy_fire_rate_pct`), left out on purpose: they cut what an enemy deals
 * (lane mode, M41) and are inert for your own damage, which is all this bound measures.
 */
const ENEMY_STATS: ReadonlySet<StatKey> = new Set<StatKey>(['bullet_resist_shred', 'spirit_resist_shred', 'amp_additive', 'amp_multiplicative', 'amp_instance', 'spirit_damage_reduction']);
/** Percent stats that combine multiplicatively in the engine (M2 spirit power %, M9 multiplicative and instance amps). */
const LOG_STATS: ReadonlySet<StatKey> = new Set<StatKey>(['spirit_power_pct', 'amp_multiplicative', 'amp_instance']);
/** M40.1 (e): self stats whose negative value the bound cannot drop (anchors: base rate, base clip, base reload). */
const NO_PENALTY_STATS: ReadonlySet<StatKey> = new Set<StatKey>(['fire_rate_pct', 'clip_size_pct', 'clip_size_flat', 'reload_time_pct']);
const SHRED_STATS: ReadonlySet<StatKey> = new Set<StatKey>(['bullet_resist_shred', 'spirit_resist_shred']);
const SLOTS = ['weapon', 'spirit', 'vitality'] as const;
type ItemSlot = (typeof SLOTS)[number];
/** −ln(1 − p) for a 100% chance (an ingredient must stay finite): any value ≥ 40 already gives a combined chance of 1 − 4e-18. */
const RIC_CAP = 40;
const EPS = 1e-9;

interface Ingr {
  kind: 'sum' | 'log' | 'shred' | 'ric' | 'spend';
  stat: StatKey;
  target: 'self' | 'enemy';
  scope: Scope;
  appliesTo: AppliesTo;
  slot?: ItemSlot;
}

interface Entry {
  key: string;
  v: number;
  c: number;
}

interface RowItemInfo {
  item: Item;
  /** M58: an ability's bullet-triggered rows at one tier (the view's `damage` holds only those); weighted as ability rows. */
  origin?: 'ability';
  /** Profiles by id in the original data (before the D⁺ transform). */
  orig: Map<string, DamageProfile>;
}

export interface BoundPrep {
  /** False when a data precondition of M40 fails for this problem: the bound is then +Infinity (nothing is ever proven). */
  ok: boolean;
  reasons: string[];
  dataset: Dataset;
  problem: Problem;
  hero: Dataset['heroes'][number];
  /** D⁺ (M40.4): every item reduced to its damage rows (cost 0, stat modifiers removed, counted triggers relaxed), and (M56) every ability stripped of its modifiers. */
  dsPlus: Dataset;
  ingredients: Ingr[];
  /** Ingredient contributions per item key (candidates and locks). */
  vec: Map<string, Array<[number, number]>>;
  /**
   * M56: what the hero's abilities give, per ingredient: for each ability the largest contribution over the tiers it can reach
   * (0 when it is left locked), summed over the abilities. Added to x(P) at every node; it costs nothing.
   */
  abilityVec: Array<[number, number]>;
  /** M40.2.2: the spirit power ceiling SP̄ at the root (items under the souls and slots, M56 abilities at their best reachable tiers). */
  spiritCeiling: number;
  /** Per ingredient, the items with a positive contribution, by value per soul and by value (M40.3). */
  perIngr: Array<{ byRatio: Entry[]; byValue: Entry[] }>;
  /** Items whose damage rows (or extra casts) can count in this measure. */
  rowItems: Map<string, RowItemInfo>;
  /** `ability_slot` definitions the booster needs for its `slot_condition` modifiers. */
  slotDefs: ConditionDef[];
  /** The conditions record the bound's engine runs use. */
  conditions: Record<string, boolean | number>;
  /** Hero abilities in input order (index i ↔ `abilities[i]`). */
  abilities: Array<Ability | undefined>;
  /** Tiers each ability can reach on its own (M40.5). */
  affordable: Tier[][];
  variants: Abilities[];
  costOf: Map<string, number>;
  slotOf: Map<string, ItemSlot>;
  /** Cheapest-first green costs, for the green-quota feasibility test. */
  window: number;
  /** Lower bound of the firing rate (M40.7): base rate, no spirit power, no fire rate %. */
  rpsLow: number;
  clipLow: number;
  /** Every cooldown-like value the measure can read (M40.1, checked per node in `cooldownsStayPositive`). */
  cdChecks: CdCheck[];
  /** M58: some ability owns a bullet-triggered row (the weapon measure then reads ability tiers; the tangent bound is skipped). */
  abilityBullet: boolean;
  /** M58: ids (`<ability>.<profile>`) of the abilities' bullet-triggered rows and of the rows they fire: not casts, in every measure. */
  castless: ReadonlySet<string>;
}

/**
 * One cooldown-like value (A14, M18): s × (add0 + sp × SP) × Π(1 − c × cooldown%/100) × (1 − item cooldown%/100 when `itemCd`).
 * The engine reads a value ≤ 0 as "no cooldown" (one cast), so it is monotone in the stats only while it stays positive.
 */
interface CdCheck { where: string; add0: number; sp: number; cdCoefs: number[]; itemCd: boolean }

function cooldownChecks(abilities: Array<Ability | undefined>, items: Item[], boons: number): CdCheck[] {
  const out: CdCheck[] = [];
  const add = (owner: Item | Ability, prop: string, negate: boolean, itemCd: boolean): void => {
    const sg = negate ? -1 : 1;
    propAtTiers(owner, prop).forEach(({ base, scales }, t) => {
      let add0 = base;
      let sp = 0;
      const cdCoefs: number[] = [];
      for (const s of scales) {
        if (s.type === 'power_increase') add0 += s.coef * boons;
        else if (s.type === 'spirit') sp += s.coef;
        else if (s.type === 'cooldown' || s.type === 'charge_cooldown') cdCoefs.push(s.coef);
      }
      out.push({ where: `${owner.key}.${prop} (tier ${t})`, add0: sg * add0, sp: sg * sp, cdCoefs, itemCd });
    });
  };
  for (const a of abilities) {
    if (!a) continue;
    for (const k of ['AbilityCooldown', 'AbilityChargeUpTime']) if (k in a.props) add(a, k, false, false);
    for (const p of a.damage as DamageProfile[]) for (const r of propsByField(p)) if (COOLDOWN_FIELDS.has(r.field)) add(a, r.prop, r.negate, false);
  }
  for (const it of items) {
    const chargeUp = hasChargeUp(it);
    if ('AbilityCooldown' in it.props) add(it, 'AbilityCooldown', false, !chargeUp); // M18: never on charge-up items
    if (chargeUp) add(it, 'AbilityChargeUpTime', false, false);
    for (const p of it.damage as DamageProfile[]) for (const r of propsByField(p)) if (COOLDOWN_FIELDS.has(r.field)) add(it, r.prop, r.negate, !chargeUp);
  }
  return out;
}

/**
 * M40.1 (per node): every cooldown that is positive with no stats stays positive at the node's ceilings (spirit power `sp`,
 * ability cooldown % `cd`, item cooldown % `icd`), and no cooldown factor turns negative. Then each cooldown is ≥ its value at
 * the ceilings in every completion and stays on the monotone side of the engine's "≤ 0 means no cooldown" rule.
 */
export function cooldownsStayPositive(checks: ReadonlyArray<CdCheck>, sp: number, cd: number, icd: number): boolean {
  for (const c of checks) {
    let f = 1;
    for (const k of c.cdCoefs) {
      const m = 1 - (k * cd) / 100;
      if (!(m > 0)) return false;
      f *= m;
    }
    if (!(c.add0 > 0)) continue; // no cooldown in any build (spirit power only lowers it, M40.1)
    const im = c.itemCd ? 1 - icd / 100 : 1;
    if (!(im > 0)) return false;
    if (!((c.add0 + Math.min(0, c.sp) * sp) * f * im > 0)) return false;
  }
  return true;
}

// ───────────────────────── value resolution (mirrors M1 / A15 for item props; an ability is read through `abilityAt`, its props as a tier leaves them) ─────────────────────────

/** M1/A15: base + Σ spirit coef × SP + Σ boon coef × boons, then `negate`. Items carry only these two scale types (checked in M40.1). */
function resolveItem(item: Item, ref: ValueRef, sp: number, boons: number): number {
  if ('const' in ref) return ref.const;
  // M50 products are ability-only (Dataset check, and M40.1 fails on one in an item): a product of affine values is not affine,
  // so hiOf / loOf would not hold for it. Resolved honestly here; never reached on valid data.
  if ('product' in ref) return ref.product.reduce((a, f) => a * resolveItem(item, f, sp, boons), 1);
  const p = item.props[ref.prop];
  if (!p) return 0;
  let v = p.value.base;
  for (const s of p.value.scales) {
    if (s.type === 'spirit') v += s.coef * sp;
    else if (s.type === 'power_increase') v += s.coef * boons;
  }
  return ref.negate === true ? -v : v;
}

/** An affine function of SP takes its extremes at the ends of [0, spHi] (M40.2). */
const hiOf = (item: Item, ref: ValueRef, boons: number, spHi: number): number => Math.max(resolveItem(item, ref, 0, boons), resolveItem(item, ref, spHi, boons));
const loOf = (item: Item, ref: ValueRef, boons: number, spHi: number): number => Math.min(resolveItem(item, ref, 0, boons), resolveItem(item, ref, spHi, boons));
const absHiOf = (item: Item, ref: ValueRef, boons: number, spHi: number): number => Math.max(Math.abs(resolveItem(item, ref, 0, boons)), Math.abs(resolveItem(item, ref, spHi, boons)));

/** M11 (mirror of the engine's investmentBonus): cumulative bonus of the last step reached. */
function investmentBonus(steps: Dataset['investment']['weapon'], spend: number): number {
  let bonus = 0;
  let best = -1;
  for (const s of steps) if (s.threshold <= spend && s.threshold > best) { best = s.threshold; bonus = s.bonus; }
  return bonus;
}

// ───────────────────────── condition states (mirror of the engine's condValue under the settings) ─────────────────────────

interface CondState { on: boolean; mult: number }

function condState(def: ConditionDef | undefined, owner: Item | null, problem: Problem, spHi: number, fight: boolean): CondState {
  if (!def) return { on: false, mult: 0 };
  const s = problem.req.settings;
  const boons = problem.boons;
  if (def.kind === 'context') {
    // M14: fixed by the settings; the threshold resolves with zero spirit power
    const t = 'const' in def.threshold ? def.threshold.const : owner ? resolveItem(owner, def.threshold, 0, boons) : NaN;
    const x = def.source === 'distance' ? s.combat.distanceMeters : s.target.currentHealthPct;
    const on = def.op === 'lt' ? x < t : def.op === 'lte' ? x <= t : def.op === 'gt' ? x > t : x >= t;
    return { on, mult: 1 };
  }
  if (def.kind === 'ability_slot') return { on: true, mult: 1 };
  const raw = s.conditions[def.id];
  let n: number;
  if (raw === undefined) {
    if (def.kind === 'stacks' && fight && def.ramp !== undefined && owner) {
      // M38: a fight replaces the default by the ramp's time average, which never exceeds min(cap, max) (M40.2)
      n = Math.min(hiOf(owner, def.ramp.cap, boons, spHi), hiOf(owner, def.max, boons, spHi));
    } else n = def.kind === 'toggle' ? (def.default ? 1 : 0) : def.default;
  } else if (typeof raw === 'boolean') n = raw ? 1 : 0;
  else n = raw;
  return { on: n > 0, mult: def.kind === 'stacks' ? n : 1 };
}

function slotValue(def: ConditionDef | undefined, problem: Problem): number | null {
  if (!def || def.kind !== 'ability_slot') return null;
  const raw = problem.req.settings.conditions[def.id];
  const ok = typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= (def.allowUltimate === false ? 3 : 4);
  return ok ? raw : def.default;
}

// ───────────────────────── M40.1 data preconditions ─────────────────────────

// M51 `pct` (a percent bonus), `maxAmount` (health scaling) and M52 `percent` (percent of health) are damage inputs; the
// health-scaling thresholds `fromPct` / `toPct` are fixed (a threshold that moved with the stats would move the interpolation)
const HIGHER_BETTER_FIELDS = new Set(['amount', 'hits', 'dps', 'perPulse', 'percentPerSecond', 'extraTargets', 'amountPctOfHit', 'increasePerTick', 'cap', 'critBonusPct', 'procChancePct', 'perHitPct', 'duration', 'pct', 'maxAmount', 'percent']);
const FIXED_FIELDS = new Set(['tickInterval', 'interval', 'fromPct', 'toPct']);
/** The fields a row's M51 percent bonuses multiply (directly or through `healthScaling` / `amountPctOfHealth`). */
const AMOUNT_FIELDS = new Set(['amount', 'dps', 'perPulse', 'percentPerSecond', 'amountPctOfHit', 'increasePerTick', 'cap', 'maxAmount', 'percent']);
const COOLDOWN_FIELDS = new Set(['cooldown']);

/**
 * Every `{ prop }` a profile reads, with the field name it sits under, whether the ref negates it (M1 `negate`), and whether it
 * is a factor of an M50 product (a factor keeps the field of the product, so `amount: { product: [...] }` reads as `amount`).
 */
function propsByField(p: DamageProfile): Array<{ field: string; prop: string; negate: boolean; inProduct: boolean }> {
  const out: Array<{ field: string; prop: string; negate: boolean; inProduct: boolean }> = [];
  const walk = (v: unknown, field: string, inProduct: boolean): void => {
    if (v === null || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach((x) => walk(x, field, inProduct)); return; }
    const rec = v as Record<string, unknown>;
    if (typeof rec.prop === 'string') out.push({ field, prop: rec.prop, negate: rec.negate === true, inProduct });
    for (const [k, x] of Object.entries(rec)) walk(x, k === 'product' ? field : k, inProduct || k === 'product');
  };
  walk(p, '', false);
  return out;
}

/** M50 products and M51 percent bonuses in a profile, with the field a product sits under, for the M40.1 checks. */
function formsOf(p: DamageProfile): { products: Array<{ field: string; factors: ValueRef[] }>; pcts: ValueRef[] } {
  const products: Array<{ field: string; factors: ValueRef[] }> = [];
  const walk = (v: unknown, field: string): void => {
    if (v === null || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach((x) => walk(x, field)); return; }
    const rec = v as Record<string, unknown>;
    if (Array.isArray(rec.product)) products.push({ field, factors: rec.product as ValueRef[] });
    for (const [k, x] of Object.entries(rec)) if (k !== 'product') walk(x, k);
  };
  walk(p, '');
  return { products, pcts: (p.multipliers ?? []).map((m) => m.pct) };
}

type ScaleList = Array<{ type: string; coef: number }>;

/**
 * A prop at every reachable tier: the base value and scales, upgrades applied in order by the engine's own A6 step
 * (`applyUpgradeDelta`: 'add' adds and appends, a scale with multiply scales the existing coefficient of its type; 'multiply'
 * multiplies both).
 */
function propAtTiers(owner: Item | Ability, key: string): Array<{ base: number; scales: ScaleList }> {
  const p0 = owner.props[key]?.value;
  const ups = 'upgrades' in owner ? owner.upgrades : [];
  let cur: ScaledValue = { base: p0?.base ?? 0, scales: (p0?.scales ?? []).map((s) => ({ ...s })) };
  const out = [cur];
  for (const u of ups) {
    const d = u.deltas[key];
    if (d) cur = applyUpgradeDelta(cur, d);
    out.push(cur);
  }
  return out;
}

/**
 * M56: an ability as it reads at tier `t` (A6, the engine's `applyUpgradeDelta` for every prop), as an owner the item helpers
 * (`resolveItem`, `condState`) can read: the props with the tier's upgrades applied, its conditions and its modifiers.
 */
function abilityAt(a: Ability, t: number): Item {
  const keys = new Set([...Object.keys(a.props), ...a.upgrades.flatMap((u) => Object.keys(u.deltas))]);
  const props: Record<string, unknown> = {};
  for (const k of keys) {
    const at = propAtTiers(a, k)[Math.min(t, a.upgrades.length)]!;
    props[k] = { key: k, unit: 'flat', label: null, cardType: null, conditional: false, ...(a.props[k] ?? {}), value: { base: at.base, scales: at.scales } };
  }
  return { key: a.key, name: a.name, props, conditions: a.conditions, modifiers: a.modifiers } as unknown as Item;
}

const MULT_SCALES = new Set(['duration', 'range', 'radius', 'cooldown', 'charge_cooldown']);
/** M54: scale types that read the hero's weapon and melee figures (L, H, B, weapon %), each non-decreasing in the boosters. */
const WEAPON_SCALES = new Set(['melee', 'heavy_melee', 'weapon_damage_increase', 'weapon_power']);

/** Profile kinds whose per-second damage cannot fall as their duration grows (M37's refreshing build-up reads it). */
const steadyRow = (p: DamageProfile | undefined): boolean =>
  p !== undefined && ((p.kind === 'dot' && p.ramp === undefined) || p.kind === 'pulse' || (p.kind === 'percent_health' && !(p.of === 'current' && p.compounding === true)));

/** Scale types the engine does not apply to a value (A16: category markers and types with no damage reading): they cannot move it. */
const INERT_SCALES = new Set(['weapon_damage', 'healing', 'damage', 'parry_cd']);

/** Every `{ prop }` in a value, condition or modifier, with its `negate` flag (M1). */
function refsIn(v: unknown): Array<{ prop: string; negate: boolean }> {
  const out: Array<{ prop: string; negate: boolean }> = [];
  const walk = (x: unknown): void => {
    if (x === null || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(walk); return; }
    const rec = x as Record<string, unknown>;
    if (typeof rec.prop === 'string') out.push({ prop: rec.prop, negate: rec.negate === true });
    Object.values(rec).forEach(walk);
  };
  walk(v);
  return out;
}

/**
 * M56, the M40.1 preconditions on ability modifiers (each returns the reason it fails, so the bound is +∞):
 * - no extra-cast modifier (a row that D⁺ would lose with the modifiers) and no magazine-limited clip modifier (M35);
 * - no product (M50) in a modifier or in a condition it reads;
 * - a modifier's value (and a resist-ignore chance) is affine in spirit power and boons at every tier it can reach: a scale of
 *   any other type (weapon, melee, duration, range, cooldown, charges) fails, and a spirit coefficient below 0 (after `negate`)
 *   fails (the value would fall as spirit power rises);
 * - a stacks condition's `max` and `ramp.cap` scale only with boons (the spirit power ceiling reads them); a context threshold
 *   only with spirit power and boons (the engine reads it at zero spirit power).
 * A scale type A16 leaves out cannot move a value, so it is allowed.
 */
function abilityModifierProblems(abilities: Array<Ability | undefined>, hasProduct: (v: unknown) => boolean): string[] {
  const bad: string[] = [];
  for (const a of abilities) {
    if (!a) continue;
    const scaleCheck = (ref: { prop: string; negate: boolean }, allowed: ReadonlySet<string>, what: string, spiritNonNeg: boolean): void => {
      for (const { scales } of propAtTiers(a, ref.prop)) {
        for (const sc of scales) {
          // a weapon_power scale replaces the base by B × burst whatever its coefficient (resolveValue), so it is never skipped
          if ((sc.coef === 0 && sc.type !== 'weapon_power') || INERT_SCALES.has(sc.type)) continue;
          if (!allowed.has(sc.type)) bad.push(`${a.key}.${ref.prop}: ${what} scale ${sc.type}`);
          else if (spiritNonNeg && sc.type === 'spirit' && (ref.negate ? -sc.coef : sc.coef) < 0) bad.push(`${a.key}.${ref.prop}: a modifier value falls as spirit power rises`);
        }
      }
    };
    for (const m of a.modifiers) {
      if (m.extraCast === true) bad.push(`${a.key}: an extra cast modifier (${m.id}, M31) is a row that the optimistic pass would lose`);
      if (m.magazineLimited === true) bad.push(`${a.key}: a magazine-limited clip modifier (M35, ${m.id}) is not covered by the fight envelope`);
      if (hasProduct(m)) bad.push(`${a.key}: a product (M50) in an ability modifier (${m.id})`);
      for (const r of refsIn([m.value, m.resistIgnoreChance])) scaleCheck(r, new Set(['spirit', 'power_increase']), 'modifier', true);
      const def = m.condition === null ? undefined : a.conditions.find((c) => c.id === m.condition);
      if (!def) continue;
      if (hasProduct(def)) bad.push(`${a.key}: a product (M50) in an ability condition (${def.id})`);
      if (def.kind === 'stacks') for (const r of refsIn([def.max, def.ramp?.cap])) scaleCheck(r, new Set(['power_increase']), 'stack cap', false);
      if (def.kind === 'context') for (const r of refsIn(def.threshold)) scaleCheck(r, new Set(['spirit', 'power_increase']), 'condition', false);
    }
  }
  return bad;
}

/**
 * M58 (M40.1): an ability's bullet-triggered rows take the item-row envelopes (M40.6–M40.8), which read the chance and the proc's
 * cooldown as item values (affine in spirit power and boons, the larger end of the range for a chance, the smaller for a cooldown).
 * So those two refs carry only spirit and power_increase scales at every tier (a cooldown scale would let a cooldown fall below the
 * envelope's, a duration scale a chance rise above it); a magazine-limited proc, a page-chain rate and a %-of-hit amount (an
 * ability row has no triggering hit) are not covered. Every other input is a damage input, whose M40.1 rules already hold for
 * ability rows, and the rows themselves come from the engine's pass.
 */
function abilityBulletProblems(abilities: Array<Ability | undefined>): string[] {
  const bad: string[] = [];
  for (const a of abilities) {
    if (!a) continue;
    for (const p of a.damage as DamageProfile[]) {
      if (!isBulletTriggered(p)) continue;
      if (p.kind === 'on_hit_proc') {
        if (p.magazineLimited === true) bad.push(`${a.key}.${p.id}: a magazine-limited bullet row (M35) is not covered on an ability (M58)`);
        if (p.rateModel === 'page_chain') bad.push(`${a.key}.${p.id}: a page-chain rate (M23) is not covered on an ability's bullet row (M58)`);
        if (p.amountPctOfHit != null) bad.push(`${a.key}.${p.id}: an ability's bullet row has no triggering hit to take a percentage of (M58)`);
        for (const ref of refsIn([p.procChancePct, p.cooldown])) {
          for (const { scales } of propAtTiers(a, ref.prop)) {
            for (const sc of scales) {
              if (sc.coef === 0 || INERT_SCALES.has(sc.type) || sc.type === 'spirit' || sc.type === 'power_increase') continue;
              bad.push(`${a.key}.${p.id}.${ref.prop}: a bullet row's chance or cooldown with a ${sc.type} scale (M58)`);
            }
          }
        }
      }
    }
  }
  return bad;
}

function checkPreconditions(hero: Dataset['heroes'][number], abilities: Array<Ability | undefined>, items: Item[], boons: number): string[] {
  const bad: string[] = [];
  const ss = hero.spiritScaling;
  for (const k of ['bulletDamage', 'roundsPerSecond', 'fireRatePct', 'clipSize'] as const) if (ss[k] < 0) bad.push(`hero spirit scaling ${k} is negative`);
  /** M54: a damage input reads heavy melee, which carries the hero's heavy melee spirit scaling (A8). */
  let readsHeavy = false;
  // `negate` (M1) flips the resolved value, so every slope is read with the sign s = −1 for a negated ref
  /**
   * `nonneg` (M50 product factors, M51 percent bonuses): the value multiplies the row, so it must be ≥ 0 at zero stats (base +
   * boons, sign included) at every tier and carry no negative coefficient of any scale type; then it is ≥ 0 and non-decreasing
   * in every stat, and so is a product of such values with a non-decreasing amount.
   */
  const okScale = (owner: Item | Ability, prop: string, field: string, negate: boolean, nonneg = false): void => {
    const sg = negate ? -1 : 1;
    for (const { base, scales } of propAtTiers(owner, prop)) {
      // the additive part before any multiplicative scale (boons are fixed by the souls); its sign decides which way a
      // multiplicative scale moves the value
      const add0 = sg * (base + scales.filter((s) => s.type === 'power_increase').reduce((a, s) => a + s.coef * boons, 0));
      const hasMult = scales.some((s) => MULT_SCALES.has(s.type) && s.coef !== 0);
      const what = field === 'pct' ? 'percent bonus (M51)' : 'product factor (M50) or amount under a percent bonus (M51)';
      if (nonneg && add0 < 0) bad.push(`${owner.key}.${prop} (${field || 'value'}): a ${what} below 0 at zero stats`);
      for (const sc of scales) {
        const s = { type: sc.type, coef: sg * sc.coef };
        const where = `${owner.key}.${prop} (${field || 'value'}${negate ? ', negated' : ''})`;
        // M40.1 (cooldown-scaled input): a `cooldown` scale with coefficient ≤ 0 multiplies by 1 + |coef| × cooldown%/100 ≥ 1, which is ≥ 0 and
        // non-decreasing in the ability cooldown % ceiling, so it keeps a factor or an amount non-negative and non-decreasing
        if (nonneg && s.type !== 'power_increase' && s.coef < 0 && s.type !== 'cooldown') bad.push(`${where}: a ${what} with a negative ${s.type} coefficient`);
        if (!('upgrades' in owner) && !['spirit', 'power_increase'].includes(s.type)) bad.push(`${where}: item scale ${s.type}`);
        if (s.type === 'power_increase') continue; // boons are fixed by the souls
        if (FIXED_FIELDS.has(field)) { bad.push(`${where}: an interval that scales (${s.type})`); continue; }
        const cooldownish = COOLDOWN_FIELDS.has(field) || prop === 'AbilityCooldown' || prop === 'AbilityChargeUpTime';
        if (cooldownish) {
          if (s.type === 'spirit' && s.coef > 0) bad.push(`${where}: cooldown grows with spirit power`);
          if ((s.type === 'cooldown' || s.type === 'charge_cooldown') && s.coef < 0) bad.push(`${where}: cooldown grows with cooldown reduction`);
          if (['duration', 'range', 'radius', 'max_charges'].includes(s.type)) bad.push(`${where}: cooldown scales with ${s.type}`);
          // M54: a weapon or melee figure only rises with the boosters, so a cooldown that read one could grow
          if (WEAPON_SCALES.has(s.type) && s.coef !== 0) bad.push(`${where}: cooldown scales with ${s.type}`);
        } else if (HIGHER_BETTER_FIELDS.has(field)) {
          // M54: melee / heavy_melee / weapon_damage_increase / weapon_power coefficients ≥ 0 at every reachable tier (L, H, B and
          // weapon % are non-decreasing in the boosters, M40.4; weapon_power's B × burst × (1 + Σcoef/100) needs Σcoef ≥ −100)
          if (['spirit', 'duration', 'range', 'radius', 'max_charges', ...WEAPON_SCALES].includes(s.type) && s.coef < 0) bad.push(`${where}: a damage input falls as ${s.type} grows`);
          // M40.1: a `cooldown` scale with coefficient ≤ 0 (the value rises with cooldown reduction, Card Trick's generation rate) is allowed:
          // the engine multiplies by 1 − coef × cooldown%/100 ≥ 1 and the engine pass reads the cooldown % at its ceiling, which is
          // at least every build's (penalties count 0, M40.2.3). With coefficient > 0 the value falls as the ceiling rises: fails.
          // `charge_cooldown` is never applied by the engine (M53), so any coefficient on a damage input is a modelling error: fails.
          if (s.type === 'cooldown' && s.coef > 0) bad.push(`${where}: a damage input falls as cooldown reduction grows`);
          if (s.type === 'charge_cooldown' && s.coef !== 0) bad.push(`${where}: a damage input scales with cooldown reduction`);
          if (s.type === 'heavy_melee' && s.coef !== 0) readsHeavy = true;
        }
      }
      // a multiplicative scale (A14) multiplies the additive part: with that part below 0 a larger stat lowers the value
      if (hasMult && add0 < 0) bad.push(`${owner.key}.${prop} (${field || 'value'}): negative value under a multiplicative scale`);
    }
  };
  const ownersProfiles: Array<[Item | Ability, DamageProfile[]]> = [
    ...abilities.filter((a): a is Ability => a !== undefined).map((a) => [a, a.damage as DamageProfile[]] as [Ability, DamageProfile[]]),
    ...items.map((i) => [i, i.damage as DamageProfile[]] as [Item, DamageProfile[]]),
  ];
  for (const [o, ps] of ownersProfiles) {
    // a row with percent bonuses multiplies its amount by them: the amount must be ≥ 0 too, or a larger bonus would lower it
    for (const p of ps) {
      const bonused = (p.multipliers ?? []).length > 0;
      for (const { field, prop, negate, inProduct } of propsByField(p)) okScale(o, prop, field, negate, inProduct || field === 'pct' || (bonused && AMOUNT_FIELDS.has(field)));
    }
    // M50–M52 forms: ability rows only (the Dataset check rejects them on items; checked again here, as the item terms of the
    // bound read item values as affine in spirit power); a product only where a larger value is better or the value is fixed;
    // const factors and const percent bonuses ≥ 0
    for (const p of ps) {
      const { products, pcts } = formsOf(p);
      const item = !('upgrades' in o);
      if (item && (products.length > 0 || pcts.length > 0 || (p.kind === 'instant' && (p.healthScaling !== undefined || p.amountPctOfHealth !== undefined)))) {
        bad.push(`${o.key}.${p.id}: a product, percent bonus, health scaling or percent-of-health hit (M50–M52) on an item row`);
      }
      for (const { field, factors } of products) {
        if (!HIGHER_BETTER_FIELDS.has(field) && !FIXED_FIELDS.has(field)) bad.push(`${o.key}.${p.id}: a product (M50) in ${field || 'a value'}, where a larger value is not always better`);
        for (const f of factors) if ('const' in f && f.const < 0) bad.push(`${o.key}.${p.id}: a product factor (M50) below 0 (${f.const})`);
      }
      for (const r of pcts) if ('const' in r && r.const < 0) bad.push(`${o.key}.${p.id}: a percent bonus (M51) below 0 (${r.const})`);
      if (pcts.length > 0) {
        const walk = (v: unknown, field: string): void => {
          if (v === null || typeof v !== 'object' || Array.isArray(v)) return;
          const rec = v as Record<string, unknown>;
          if (typeof rec.const === 'number' && AMOUNT_FIELDS.has(field) && rec.const < 0) bad.push(`${o.key}.${p.id}: an amount below 0 (${field}) under a percent bonus (M51)`);
          for (const [k, x] of Object.entries(rec)) if (k !== 'multipliers' && k !== 'product') walk(x, k);
        };
        walk(p, '');
      }
    }
    if ('AbilityCooldown' in o.props) okScale(o, 'AbilityCooldown', 'cooldown', false);
    if ('AbilityChargeUpTime' in o.props) okScale(o, 'AbilityChargeUpTime', 'cooldown', false);
    // M53: the gap between charges shortens or stays as the stats rise (no spirit growth, no duration or charge scale)
    if ('upgrades' in o && ('AbilityCooldownBetweenCharge' in o.props || o.upgrades.some((u) => 'AbilityCooldownBetweenCharge' in u.deltas))) okScale(o, 'AbilityCooldownBetweenCharge', 'cooldown', false);
    // M59: a build-up's per-target cooldown is an ability row's: an item's build-up envelopes (M40.6–M40.7, the tangent bound) read no cooldown
    if (!('upgrades' in o)) for (const p of ps) if (p.kind === 'build_up' && p.cooldown != null) bad.push(`${o.key}.${p.id}: a build-up cooldown on an item row (M59: ability rows only)`);
    // M37: a refreshing build-up is bounded by its triggered row's per-second damage, which must not fall as duration grows
    for (const p of ps) {
      if (p.kind !== 'build_up' || p.refreshOnHit !== true) continue;
      const t = ps.find((q) => q.id === p.onTrigger);
      if (!steadyRow(t)) bad.push(`${o.key}: a refreshing build-up (M37) triggers a ${t?.kind ?? 'missing'} row whose per-second damage can fall as its duration grows (ramp or compounding)`);
    }
  }
  // M54: H carries the hero's heavy melee spirit scaling (A8); with a negative one more spirit power would lower a heavy-melee-scaled row
  if (readsHeavy && ss.heavyMelee < 0) bad.push('hero spirit scaling heavyMelee is negative and a damage input reads heavy melee (M54)');
  // M50: a product anywhere in an item modifier or condition (a value, a threshold, a stack cap) is not affine in spirit power,
  // which the item terms assume (M40.1); the Dataset check rejects it in data, the bound fails on it too
  const hasProduct = (v: unknown): boolean =>
    v !== null && typeof v === 'object' && (Array.isArray(v) ? v.some(hasProduct) : 'product' in v || Object.values(v).some(hasProduct));
  // M56 (M40.1): an ability's modifiers become ingredients at the best reachable tier; the preconditions below make each one an
  // item-like ingredient (a value affine in spirit power and boons, a condition fixed by the settings, no row)
  bad.push(...abilityModifierProblems(abilities, hasProduct));
  bad.push(...abilityBulletProblems(abilities)); // M58
  for (const it of items) {
    for (const m of it.modifiers) if (hasProduct(m)) bad.push(`${it.key}: a product (M50) in an item modifier (${m.id})`);
    for (const c of it.conditions) if (hasProduct(c)) bad.push(`${it.key}: a product (M50) in an item condition (${c.id})`);
    for (const m of it.modifiers) {
      if (m.magazineLimited === true) bad.push(`${it.key}: a magazine-limited clip modifier (M35) is not covered by the fight envelope`);
      if ('prop' in m.value) for (const s of it.props[m.value.prop]?.value.scales ?? []) if (!['spirit', 'power_increase'].includes(s.type)) bad.push(`${it.key}.${m.value.prop}: modifier scale ${s.type}`);
    }
    for (const c of it.conditions) {
      if (c.kind !== 'stacks') continue;
      // stack caps must not depend on spirit power (the SP ceiling itself reads them)
      for (const r of [c.max, c.ramp?.cap]) if (r && 'prop' in r) for (const s of it.props[r.prop]?.value.scales ?? []) if (s.type !== 'power_increase') bad.push(`${it.key}.${r.prop}: stack cap scale ${s.type}`);
    }
  }
  return [...new Set(bad)];
}

// ───────────────────────── M40.4 the D⁺ transform ─────────────────────────

const hasChargeUp = (o: Item): boolean => 'AbilityChargeUpTime' in o.props;

/** Rows-only copy: cost 0, no stat modifiers (extra casts stay: they are rows), counted triggers relaxed, M33 off. */
function rowsOnly(item: Item): Item {
  const damage = (item.damage as DamageProfile[]).map((p): DamageProfile => {
    if (p.kind === 'percent_health' && p.afterTrigger === true) {
      const { afterTrigger: _a, ...rest } = p;
      return rest;
    }
    if (p.kind === 'on_hit_proc' && (p.minTriggerDamage != null || p.accumulate !== undefined || p.ultimateOnly === true)) {
      const { minTriggerDamage: _m, accumulate: _c, ultimateOnly: _u, ...rest } = p;
      return rest;
    }
    return p;
  });
  return { ...item, cost: 0 as Item['cost'], modifiers: item.modifiers.filter((m) => m.extraCast === true), damage };
}

/** D⁺ for an ability (M56, M57): no modifiers (the boosters carry them) and no `lasts` (a timed condition is plainly on). */
function stripAbility(a: Ability): Ability {
  const timed = a.conditions.some((c) => (c.kind === 'toggle' || c.kind === 'stacks') && c.lasts !== undefined);
  if (a.modifiers.length === 0 && !timed) return a;
  return {
    ...a,
    modifiers: [],
    conditions: a.conditions.map((c) => {
      if ((c.kind === 'toggle' || c.kind === 'stacks') && c.lasts !== undefined) { const { lasts: _l, ...rest } = c; return rest as ConditionDef; }
      return c;
    }),
  };
}

// ───────────────────────── preparation (once per problem) ─────────────────────────

function appliesKey(a: AppliesTo): string {
  if (a === undefined) return '';
  return a.kind === 'slot_condition' ? `slot:${a.condition}` : a.kind;
}

export function prepareBound(dataset: Dataset, problem: Problem): BoundPrep {
  const req = problem.req;
  const hero = dataset.heroes.find((h) => h.key === req.heroKey)!;
  const abilities = hero.abilityKeys.map((k) => dataset.abilities.find((a) => a.key === k));
  const itemByKey = new Map(dataset.items.map((i) => [i.key, i] as const));
  const pool = [...problem.locked, ...problem.candidates].map((c) => itemByKey.get(c.key)!).filter((i) => i !== undefined);
  const fight = req.measure.kind === 'fight';
  const global = new Map(dataset.globalConditions.map((c) => [c.id, c] as const));

  const reasons = checkPreconditions(hero, abilities, pool, problem.boons);
  /** M40.1 (e): penalties the bound cannot drop, found once the ingredient pass has the values (spirit power ceiling) in hand. */
  const lateBad: string[] = [];

  // root spirit power ceiling, used only to bound SP-scaled modifier values (M40.2): SP = (boons + flat + investment) × Π(1 + %)
  // (M2), with the flat sum and Σ ln(1 + %) each at their M40.3 knapsack maximum over the pool under the souls and slots, and
  // the spirit spend at min(souls, every spirit item's cost). Each is ≥ its value in any build, and M2 is monotone in each.
  const flatE: Entry[] = [];
  const pctE: Entry[] = [];
  let spiritSpend = 0;
  for (const it of pool) {
    if (it.slot === 'spirit') spiritSpend += it.cost;
    let f = 0;
    let lp = 0;
    for (const m of it.modifiers) {
      if (m.target !== 'self' || m.extraCast === true) continue;
      if (m.stat === 'spirit_power') f += Math.max(0, resolveItem(it, m.value, 0, problem.boons)) * stackCeil(it, m);
      else if (m.stat === 'spirit_power_pct') lp += Math.log(1 + (Math.max(0, resolveItem(it, m.value, 0, problem.boons)) * stackCeil(it, m)) / 100);
    }
    if (f > 0) flatE.push({ key: it.key, v: f, c: it.cost });
    if (lp > 0) pctE.push({ key: it.key, v: lp, c: it.cost });
  }
  const lpAll = (es: Entry[]): number => lpKnapsack([...es].sort((a, b) => b.v / b.c - a.v / a.c), [...es].sort((a, b) => b.v - a.v), () => true, req.souls, problem.slots);
  // M56: what the abilities give is a constant per ability, its largest over the tiers it can reach (a modifier below its tier, or
  // an ability left locked, gives 0); conditions are not looked at (a superset), values are at zero spirit power (M2)
  const affordable: Tier[][] = [0, 1, 2, 3].map((i) => [...new Set(problem.tierSets.map((s) => s[i]).filter((t): t is Tier => t !== 'locked' && t !== undefined))].sort());
  let abilityFlat = 0;
  let abilityLn = 0;
  abilities.forEach((a, i) => {
    if (!a) return;
    let bestF = 0;
    let bestL = 0;
    for (const t of affordable[i]!) {
      const view = abilityAt(a, t);
      let f = 0;
      let l = 0;
      for (const m of a.modifiers) {
        if (m.target !== 'self' || m.extraCast === true || m.minTier > t) continue;
        if (m.stat === 'spirit_power') f += Math.max(0, resolveItem(view, m.value, 0, problem.boons)) * stackCeil(view, m);
        else if (m.stat === 'spirit_power_pct') l += Math.log(1 + (Math.max(0, resolveItem(view, m.value, 0, problem.boons)) * stackCeil(view, m)) / 100);
      }
      bestF = Math.max(bestF, f);
      bestL = Math.max(bestL, l);
    }
    abilityFlat += bestF;
    abilityLn += bestL;
  });
  const flatAll = hero.perBoon.spiritPower * problem.boons + lpAll(flatE) + abilityFlat + investmentBonus(dataset.investment.spirit, Math.min(req.souls, spiritSpend));
  const spHi = Math.max(0, flatAll * Math.exp(lpAll(pctE) + abilityLn));

  function stackCeil(it: Item, m: Modifier): number {
    if (m.condition === null) return 1;
    const def = it.conditions.find((c) => c.id === m.condition);
    if (!def || def.kind !== 'stacks') return 1;
    const raw = req.settings.conditions[def.id];
    const mx = resolveItem(it, def.max, 0, problem.boons); // SP-free by M40.1
    return Math.max(1, typeof raw === 'number' ? raw : 0, def.default, mx);
  }

  // M40.2 ingredients
  const ingredients: Ingr[] = [];
  const index = new Map<string, number>();
  const idx = (g: Ingr): number => {
    const k = `${g.kind}|${g.stat}|${g.target}|${g.scope}|${appliesKey(g.appliesTo)}|${g.slot ?? ''}`;
    let i = index.get(k);
    if (i === undefined) {
      i = ingredients.length;
      ingredients.push(g);
      index.set(k, i);
    }
    return i;
  };
  const slotDefs = new Map<string, ConditionDef>();
  const vec = new Map<string, Array<[number, number]>>();
  /**
   * M40.2 for one owner: each modifier that counts under the settings adds its contribution to its ingredient. An item reads at
   * tier 0 (`minTier` > 0 never counts); an ability (M56) is read at one tier with its props as that tier's upgrades leave them.
   */
  const contribute = (it: Item, mods: Modifier[], tier: number, add: (i: number, v: number) => void): void => {
    for (const m of mods) {
      if (m.extraCast === true) continue; // a row (M31), not a stat
      if (m.minTier > tier) continue;
      if (m.requires === 'headshots' && !(req.settings.combat.headshotRate > 0)) continue; // M20: fixed by the settings
      // M20 `spirit_damage` depends on the build: counted as on (optimistic)
      let mult = 1;
      if (m.condition !== null) {
        const def = it.conditions.find((c) => c.id === m.condition) ?? global.get(m.condition);
        const st = condState(def, it, problem, spHi, fight);
        if (!st.on) continue;
        mult = st.mult;
      }
      if (m.appliesTo?.kind === 'slot_condition') {
        const def = it.conditions.find((c) => c.id === (m.appliesTo as { condition: string }).condition);
        if (def) slotDefs.set(def.id, def);
      }
      if (m.resistIgnoreChance !== undefined) {
        // M32: chances combine as independent events, so −ln(1 − p) adds
        const p = Math.min(100, Math.max(0, hiOf(it, m.resistIgnoreChance, problem.boons, spHi)));
        add(idx({ kind: 'ric', stat: 'bullet_resist_shred', target: 'enemy', scope: 'bullet', appliesTo: undefined }), p >= 100 ? RIC_CAP : Math.min(RIC_CAP, -Math.log(1 - p / 100)));
        // the engine also applies the modifier's own stat and value (N2): fall through to the normal handling
      }
      const enemy = m.target === 'enemy';
      if (enemy !== ENEMY_STATS.has(m.stat)) continue; // the engine ignores self amps and enemy non-enemy stats
      // M40.1 (e): a penalty counts as 0 only where dropping it is provably safe. These stats have an anchor in the fight bound
      // (rpsLow, clipLow, the reload) or raise damage when negative, so a value that can be below 0 fails the precondition.
      if (NO_PENALTY_STATS.has(m.stat) || (m.stat === 'spirit_damage_reduction' && enemy)) {
        if (loOf(it, m.value, problem.boons, spHi) < 0) lateBad.push(`${it.key}: a ${m.stat} modifier (${m.id}) can be below 0 (M40.1 (e): ${m.stat === 'spirit_damage_reduction' ? 'a negative reduction raises the damage taken' : 'the fight bound anchors the rate, the clip and the reload at their base values'})`);
      }
      // N1: total spirit power must stay >= 0 so every value is read inside [0, SP̄]: no spirit power penalty at all
      if ((m.stat === 'spirit_power' || m.stat === 'spirit_power_pct') && !enemy && resolveItem(it, m.value, 0, problem.boons) < 0) lateBad.push(`${it.key}: a ${m.stat} penalty (${m.id}) could push spirit power below 0, outside the range the values are read over (M40.1 (e))`);
      if (m.stat === 'spirit_damage_reduction') continue; // it lowers your spirit damage: a penalty, counted as 0
      const spAt = m.stat === 'spirit_power' || m.stat === 'spirit_power_pct' ? 0 : spHi; // SP stats resolve at zero SP (M2)
      const appliesTo = m.exceptUltimate === true ? undefined : m.appliesTo; // exceptUltimate: counted for the ultimate too (optimistic)
      if (SHRED_STATS.has(m.stat)) {
        add(idx({ kind: 'shred', stat: m.stat, target: 'enemy', scope: m.scope, appliesTo }), absHiOf(it, m.value, problem.boons, spAt) * mult);
        continue;
      }
      const v = (spAt === 0 ? resolveItem(it, m.value, 0, problem.boons) : hiOf(it, m.value, problem.boons, spAt)) * mult;
      if (!(v > 0)) continue; // penalties count as 0 (spec 6.6.3)
      if (LOG_STATS.has(m.stat)) add(idx({ kind: 'log', stat: m.stat, target: m.target, scope: enemy ? m.scope : 'all', appliesTo }), Math.log(1 + v / 100));
      else add(idx({ kind: 'sum', stat: m.stat, target: m.target, scope: enemy ? m.scope : 'all', appliesTo }), v);
    }
  };
  for (const it of pool) {
    const acc = new Map<number, number>();
    const add = (i: number, v: number): void => {
      if (v > 0 && Number.isFinite(v)) acc.set(i, (acc.get(i) ?? 0) + v);
    };
    add(idx({ kind: 'spend', stat: 'max_health', target: 'self', scope: 'all', appliesTo: undefined, slot: it.slot }), it.cost);
    contribute(it, it.modifiers, 0, add);
    vec.set(it.key, [...acc.entries()]);
  }
  // M56: per ability and ingredient, the largest contribution over the tiers the ability can reach (the sum over its own
  // modifiers at that tier), then summed over the abilities: ≥ the contribution of every valid tier set, ingredient by ingredient
  const abilityAcc = new Map<number, number>();
  abilities.forEach((a, i) => {
    if (!a || a.modifiers.length === 0) return;
    const best = new Map<number, number>();
    for (const t of affordable[i]!) {
      const acc = new Map<number, number>();
      contribute(abilityAt(a, t), a.modifiers, t, (j, v) => {
        if (v > 0 && Number.isFinite(v)) acc.set(j, (acc.get(j) ?? 0) + v);
      });
      for (const [j, v] of acc) if (v > (best.get(j) ?? 0)) best.set(j, v);
    }
    for (const [j, v] of best) abilityAcc.set(j, (abilityAcc.get(j) ?? 0) + v);
  });
  const costOf = new Map(pool.map((i) => [i.key, i.cost] as const));
  const slotOf = new Map(pool.map((i) => [i.key, i.slot as ItemSlot] as const));
  const perIngr = ingredients.map(() => ({ byRatio: [] as Entry[], byValue: [] as Entry[] }));
  for (const it of pool) {
    if (problem.locked.some((l) => l.key === it.key)) continue;
    for (const [i, v] of vec.get(it.key) ?? []) perIngr[i]!.byRatio.push({ key: it.key, v, c: it.cost });
  }
  for (const g of perIngr) {
    g.byValue = [...g.byRatio].sort((a, b) => b.v - a.v);
    g.byRatio.sort((a, b) => b.v / b.c - a.v / a.c);
  }

  // rows that count in this measure (M40.6–M40.8)
  const kind = req.measure.kind;
  const rowItems = new Map<string, RowItemInfo>();
  for (const it of pool) {
    const ps = it.damage as DamageProfile[];
    const rowful = kind === 'weapon'
      ? ps.some((p) => p.kind === 'build_up' || (p.kind === 'on_hit_proc' && (p.trigger === 'bullet' || p.trigger === 'headshot')))
      : ps.length > 0 || it.modifiers.some((m) => m.extraCast === true);
    if (rowful) rowItems.set(it.key, { item: it, orig: new Map(ps.map((p) => [p.id, p] as const)) });
  }

  const conditions: Record<string, boolean | number> = { ...req.settings.conditions };
  if (fight) {
    // M38: stated stack counts win over the ramp; the bound states min(cap, max) so profile gates see at least the ramp's average
    for (const it of pool) for (const c of it.conditions) {
      if (c.kind === 'stacks' && c.ramp !== undefined && conditions[c.id] === undefined) conditions[c.id] = Math.min(hiOf(it, c.ramp.cap, problem.boons, spHi), hiOf(it, c.max, problem.boons, spHi));
    }
    // M56: an ability's stored ramp the same way, at the largest value over the tiers it can reach
    abilities.forEach((a, i) => {
      if (a) for (const c of a.conditions) {
        if (c.kind !== 'stacks' || c.ramp === undefined || conditions[c.id] !== undefined) continue;
        conditions[c.id] = Math.max(0, ...affordable[i]!.map((t) => { const v = abilityAt(a, t); return Math.min(hiOf(v, c.ramp!.cap, problem.boons, spHi), hiOf(v, c.max, problem.boons, spHi)); }));
      }
    });
  }

  const tiersUsed = [...new Set(affordable.flat())].sort();
  // M58: ids of the abilities' bullet-triggered rows and of the rows they fire (not casts), whatever the tier or condition
  const castless = new Set<string>();
  for (const a of abilities) {
    if (!a) continue;
    for (const p of a.damage as DamageProfile[]) {
      if (!isBulletTriggered(p)) continue;
      castless.add(`${a.key}.${p.id}`);
      if (p.kind === 'build_up') castless.add(`${a.key}.${p.onTrigger}`);
      else if (p.kind === 'on_hit_proc') for (const id of p.onTrigger ?? []) castless.add(`${a.key}.${id}`);
    }
  }
  const abilityBullet = abilities.some((a) => a !== undefined && (a.damage as DamageProfile[]).some(isBulletTriggered));
  // the weapon measure reads no ability rows, except (M58) an ability's bullet rows, which need the ability tiers
  const variants: Abilities[] = kind === 'weapon' && !abilityBullet ? [['locked', 'locked', 'locked', 'locked']] : tiersUsed.map((t) => [t, t, t, t] as Abilities);
  if (variants.length === 0) variants.push(['locked', 'locked', 'locked', 'locked']);

  const w = hero.weapon;
  const rpsLow = w.spin ? w.spin.roundsPerSecondAtMaxSpin : w.roundsPerSecond;
  const clipLow = Math.floor(w.clipSize + 1e-9);

  const allReasons = [...new Set([...reasons, ...lateBad])];
  return {
    ok: allReasons.length === 0,
    reasons: allReasons,
    dataset,
    problem,
    hero,
    // M56: D⁺ runs with every ability's modifiers removed (the boosters carry them: `abilityVec`)
    // M57: a timed condition is plainly on in D⁺ (`lasts` dropped: the share is ≤ 1, and the windows only remove damage)
    dsPlus: { ...dataset, items: dataset.items.map(rowsOnly), abilities: dataset.abilities.map(stripAbility) },
    ingredients,
    vec,
    abilityVec: [...abilityAcc.entries()],
    spiritCeiling: spHi,
    perIngr,
    rowItems,
    slotDefs: [...slotDefs.values()],
    conditions,
    abilities,
    affordable,
    variants,
    costOf,
    slotOf,
    window: req.measure.kind === 'fight' ? req.measure.windowSeconds ?? 10 : 0,
    rpsLow,
    clipLow,
    cdChecks: cooldownChecks(abilities, pool, problem.boons),
    abilityBullet,
    castless,
  };
}

// ───────────────────────── M40.3 knapsack relaxations ─────────────────────────

/**
 * LP relaxation of max Σ vᵢzᵢ subject to Σ cᵢzᵢ ≤ B, Σ zᵢ ≤ K, 0 ≤ z ≤ 1: the smaller of the souls-only fractional knapsack
 * (Dantzig) and the slots-only top-K sum. Each drops one constraint, so each is ≥ the integer optimum.
 */
export function lpKnapsack(byRatio: ReadonlyArray<Entry>, byValue: ReadonlyArray<Entry>, member: (k: string) => boolean, budget: number, slots: number): number {
  if (budget <= 0 || slots <= 0) return 0;
  let a = 0;
  let left = budget;
  for (const e of byRatio) {
    if (!member(e.key)) continue;
    if (e.c <= left) { a += e.v; left -= e.c; } else { a += (e.v * left) / e.c; break; }
  }
  let b = 0;
  let n = 0;
  for (const e of byValue) {
    if (n >= slots) break;
    if (!member(e.key)) continue;
    b += e.v;
    n++;
  }
  return Math.min(a, b);
}

/**
 * What a completion may still add: souls B, slots K, and `need` more greens from R, whose cheapest `need` cost `greenCost`.
 * Every completion owns at least `need` greens of R, so its non-green part fits in B − greenCost souls and K − need slots
 * (M40.3, the green split).
 */
export interface Room {
  B: number;
  K: number;
  need: number;
  greenCost: number;
  green: (k: string) => boolean;
  /** R's greens, cheapest first (the exact knapsack needs the zero-value ones a completion may buy for the quota). */
  greens: Entry[];
}

export function roomFor(prep: BoundPrep, P: string[], R: Iterable<string>, B: number, K: number): Room {
  const green = (k: string): boolean => prep.slotOf.get(k) === 'vitality';
  const need = Math.max(0, prep.problem.req.minGreen - P.filter(green).length);
  const greens = [...R].filter(green).map((k) => ({ key: k, v: 0, c: prep.costOf.get(k)! })).sort((a, b) => a.c - b.c);
  const greenCost = need > greens.length ? Infinity : greens.slice(0, need).reduce((a, e) => a + e.c, 0);
  return { B, K, need, greenCost, green, greens };
}

/** The room left once `k` (from R) is bought, R becoming `rest`. */
function roomAfter(prep: BoundPrep, room: Room, k: string, rest: Iterable<string>): Room {
  const need = Math.max(0, room.need - (room.green(k) ? 1 : 0));
  const inRest = new Set(rest);
  const greens = room.greens.filter((e) => e.key !== k && inRest.has(e.key));
  const greenCost = need > greens.length ? Infinity : greens.slice(0, need).reduce((a, e) => a + e.c, 0);
  return { B: room.B - prep.costOf.get(k)!, K: room.K - 1, need, greenCost, green: room.green, greens };
}

/** Budgets above this many cost units fall back to the LP relaxation (the DP grows with the budget). */
const DP_MAX_UNITS = 64;

/**
 * M40.3, exact: the integer maximum of Σ vᵢzᵢ over z ∈ {0, 1} with Σ cᵢzᵢ ≤ B, Σ zᵢ ≤ K and at least `need` greens of R
 * (component exclusions ignored, so it is still a relaxation of the completions: ≥ their maximum, and ≤ the LP). Items with
 * v ≤ 0 are dropped except the `need` cheapest zero-value greens, which are all a completion would buy for the quota. A
 * dynamic programme over (cost units, items, greens) when the costs share a unit and the budget is at most DP_MAX_UNITS
 * units; otherwise the LP (`knap`). −∞ when nothing fits.
 */
export function dpRoom(entries: ReadonlyArray<Entry>, room: Room): number {
  if (!(room.greenCost <= room.B) || room.need > room.K) return -Infinity;
  const pos = entries.filter((e) => e.v > 0);
  const taken = new Set(pos.map((e) => e.key));
  const zeroGreens = room.need > 0 ? room.greens.filter((e) => !taken.has(e.key)).slice(0, room.need) : [];
  const items = [...pos, ...zeroGreens];
  if (items.length === 0) return 0;
  let unit = 0;
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  for (const e of items) unit = gcd(unit, Math.round(e.c));
  if (!(unit > 0) || items.some((e) => Math.round(e.c) !== e.c)) return knapRoom(pos, room);
  const U = Math.floor(room.B / unit + 1e-9);
  if (U > DP_MAX_UNITS) return knapRoom(pos, room);
  const K = Math.min(room.K, items.length);
  const G = room.need;
  // dp[(u·(K+1) + k)·(G+1) + g]: best value with exactly u units, k items, min(G, greens) greens
  const W = (K + 1) * (G + 1);
  const dp = new Float64Array((U + 1) * W).fill(-Infinity);
  dp[0] = 0;
  for (const e of items) {
    const c = Math.round(e.c / unit);
    const gi = room.green(e.key) ? 1 : 0;
    const v = Math.max(0, e.v);
    for (let u = U; u >= c; u--) {
      for (let k = K; k >= 1; k--) {
        for (let g = G; g >= 0; g--) {
          const from = dp[((u - c) * (K + 1) + (k - 1)) * (G + 1) + g]!;
          if (from === -Infinity) continue;
          const to = ((u * (K + 1) + k) * (G + 1)) + Math.min(G, g + gi);
          if (from + v > dp[to]!) dp[to] = from + v;
        }
      }
    }
  }
  let best = -Infinity;
  for (let u = 0; u <= U; u++) for (let k = 0; k <= K; k++) { const x = dp[(u * (K + 1) + k) * (G + 1) + G]!; if (x > best) best = x; }
  return best;
}

const roomFeasible = (r: Room): boolean => r.B >= 0 && r.K >= 0 && r.need <= r.K && r.greenCost <= r.B;

/**
 * M40.3 with the green split: min(LP over R, LP over R's greens + LP over R's non-greens in the reduced room). Both terms
 * are ≥ the integer maximum over the completions, so their minimum is too.
 */
export function lpRoom(byRatio: ReadonlyArray<Entry>, byValue: ReadonlyArray<Entry>, member: (k: string) => boolean, room: Room): number {
  const all = lpKnapsack(byRatio, byValue, member, room.B, room.K);
  if (room.need <= 0) return all;
  const g: Entry[] = [];
  const n: Entry[] = [];
  for (const e of byRatio) if (member(e.key)) (room.green(e.key) ? g : n).push(e);
  return Math.min(all, splitMax(g, n, room).value);
}

/** Dantzig's fractional knapsack on a ratio-sorted list as a function of the budget: concave, piecewise linear. */
interface Curve { cum: number[]; val: number[]; list: ReadonlyArray<Entry>; cap: number }

function curve(list: ReadonlyArray<Entry>, slots: number): Curve {
  const cum = [0];
  const val = [0];
  for (const e of list) { cum.push(cum[cum.length - 1]! + e.c); val.push(val[val.length - 1]! + e.v); }
  // the slots-only relaxation caps the value at the top `slots` values (min of two concave functions is concave)
  const cap = [...list].map((e) => e.v).sort((a, b) => b - a).slice(0, Math.max(0, slots)).reduce((a, v) => a + v, 0);
  return { cum, val, list, cap };
}

function curveAt(cv: Curve, b: number): number {
  if (b <= 0) return 0;
  let lo = 0;
  let hi = cv.cum.length - 1;
  if (b >= cv.cum[hi]!) return Math.min(cv.cap, cv.val[hi]!);
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cv.cum[m]! <= b) lo = m; else hi = m; }
  const f = (b - cv.cum[lo]!) / (cv.cum[hi]! - cv.cum[lo]!);
  return Math.min(cv.cap, cv.val[lo]! + f * (cv.val[hi]! - cv.val[lo]!));
}

/** Budgets where a curve bends: its breakpoints and where it meets its cap. */
function kinks(cv: Curve): number[] {
  const out = [...cv.cum];
  for (let i = 1; i < cv.val.length; i++) {
    if (cv.val[i - 1]! < cv.cap && cv.val[i]! >= cv.cap) {
      const f = (cv.cap - cv.val[i - 1]!) / (cv.val[i]! - cv.val[i - 1]!);
      out.push(cv.cum[i - 1]! + f * (cv.cum[i]! - cv.cum[i - 1]!));
    }
  }
  return out;
}

/**
 * M40.3 green split: a completion's greens from R cost some b in [greenCost, B] and its non-greens fit in B − b (and K − need
 * slots), so its value is at most max over b of Fg(b) + Fn(B − b). Both are concave and piecewise linear, so the maximum is at
 * an end or at a bend of either one.
 */
function splitMax(g: ReadonlyArray<Entry>, n: ReadonlyArray<Entry>, room: Room): { value: number; bg: number } {
  if (!(room.greenCost <= room.B)) return { value: -Infinity, bg: room.B };
  const cg = curve(g, room.K);
  const cn = curve(n, room.K - room.need);
  const pts = new Set<number>([room.greenCost, room.B]);
  for (const b of kinks(cg)) if (b >= room.greenCost && b <= room.B) pts.add(b);
  for (const b of kinks(cn)) { const x = room.B - b; if (x >= room.greenCost && x <= room.B) pts.add(x); }
  let best = -Infinity;
  let bg = room.B;
  for (const b of pts) {
    const v = curveAt(cg, b) + curveAt(cn, room.B - b);
    if (v > best) { best = v; bg = b; }
  }
  return { value: best, bg };
}

function knapRoom(entries: ReadonlyArray<Entry>, room: Room): number {
  const byRatio = [...entries].sort((a, b) => b.v / b.c - a.v / a.c);
  const byValue = [...entries].sort((a, b) => b.v - a.v);
  return lpRoom(byRatio, byValue, () => true, room);
}

/** The knapsack every M40 step uses: the exact DP where it applies (tighter), else the LP. Both are valid relaxations. */
const knap = (entries: ReadonlyArray<Entry>, room: Room): number => dpRoom(entries, room);

// ───────────────────────── engine helpers mirrored for envelopes (fight timeline M38, reload M4/M16, castTimes) ─────────────────────────

function reloadSeconds(w: Dataset['heroes'][number]['weapon'], clip: number, pct: number): number {
  const base = w.reloadSingle ? w.reloadDelay + w.reloadTime * clip : w.reloadTime + w.reloadDelay;
  return pct === 0 ? base : base * Math.max(0, 1 - pct / 100);
}

function castCount(cooldown: number | null, seconds: number): number {
  if (!(seconds > 0)) return 0;
  if (cooldown === null || !(cooldown > 0) || !Number.isFinite(cooldown)) return 1;
  return Math.min(10000, Math.ceil(seconds / cooldown - 1e-9));
}

/**
 * M38 / M53: a row's cast times, the engine's own function (an ability row's charges included). M40.7: the k-th cast time never
 * comes later with more charges, a shorter cooldown or a shorter gap (a max-plus recursion in them), so at the node's ceilings
 * (bonus charges at their ceiling, cooldown at its smallest; the gap is not cut by cooldown reduction) every cast comes no later
 * and there are at least as many casts in the window as in any completion.
 */
const castTimes = (r: Pick<DamageSourceResult, 'cooldownSeconds' | 'charges'>, seconds: number): number[] =>
  abilityCastTimes(r.cooldownSeconds, seconds, r.charges ?? null);

/** M53: the whole charges of a count (at least 1), as the engine's combo counts them. */
const wholeCharges = (count: number | undefined): number => (count === undefined ? 1 : Math.max(1, Math.floor(count + 1e-9)));

/** M38 fireSeconds, for a magazine of `clip` rounds at `rps` (no M35 limited rounds: excluded by M40.1). */
function fireSeconds(rps: number, clip: number, reload: number, seconds: number): number {
  if (!(seconds > 0) || !(rps > 0)) return 0;
  const f = clip / rps;
  let fire = Math.min(f, seconds);
  const t0 = f + reload;
  if (t0 >= seconds) return fire;
  const left = seconds - t0;
  const cycle = f + reload;
  if (cycle <= 1e-9) return fire + (f > 0 ? left : 0);
  const n = Math.floor(left / cycle);
  fire += n * f + Math.min(left - n * cycle, f);
  return fire;
}

/**
 * M40.6: the envelope of M23's page-chain rate hps / max(1, floor(hps·cd + 100/c + δ)) (cooldown cd > 0, chance c %) as
 * min(hps × perBullet, 1/cd when `cdCap`). Non-decreasing in c, so the largest chance gives the ceiling.
 * - the max(1, …) makes the rate ≤ hps for every c: perBullet ≤ 1;
 * - c < 100: floor(y) > y − 1 gives rate < hps / (hps·cd + 100/c − 1) ≤ min(hps·c/(100 − c), 1/cd);
 * - c = 100: floor(hps·cd + 1 + δ) > hps·cd, so rate < 1/cd;
 * - c > 100: 100/c < 1 and floor(hps·cd + 100/c) can be below hps·cd, so there is no cooldown cap: rate ≤ hps.
 */
export function pageChainEnvelope(chancePct: number): { perBullet: number; cdCap: boolean } {
  if (!(chancePct > 0)) return { perBullet: 0, cdCap: true };
  if (chancePct > 100) return { perBullet: 1, cdCap: false };
  if (chancePct === 100) return { perBullet: 1, cdCap: true };
  return { perBullet: Math.min(1, chancePct / (100 - chancePct)), cdCap: true };
}

/**
 * M40.6: a tighter ceiling on M23's page-chain rate for hits per second `hps` (the trigger's: weapon hits × the headshot rate
 * for a headshot trigger), chance c % and cooldown `cd` > 0. floor(y) > y − 1 gives, for c ≤ 100,
 * rate < hps / (hps·cd + 100/c − 1) = 1 / (cd + K/hps) with K = 100/c − 1 ≥ 0, and max(1, …) gives rate ≤ hps; for c > 100
 * only rate ≤ hps holds. Non-decreasing in hps and c, non-increasing in cd. (`pageChainEnvelope` is the looser per-bullet form
 * the fight envelope uses.)
 */
export function pageChainRateCeil(hps: number, chancePct: number, cd: number): number {
  const h = Math.max(0, hps);
  if (!(chancePct > 0) || !(h > 0)) return 0;
  if (chancePct > 100) return h;
  const K = 100 / chancePct - 1;
  return Math.min(h, 1 / (cd + K / h));
}

// ───────────────────────── node evaluation ─────────────────────────

interface AbilityView {
  /**
   * Per ability index, per tier: per-use sum (one cast: what an extra cast repeats), combo sum (one cast per charge, M53), fight
   * cast envelope, largest single hit after amps, cast count in the window (M53 charges included), slot.
   */
  perUse: Array<Map<Tier, number>>;
  combo: Array<Map<Tier, number>>;
  fight: Array<Map<Tier, number>>;
  maxHit: Array<Map<Tier, number>>;
  casts: Array<Map<Tier, number>>;
  /** M58: per ability and tier, the weapon-measure envelope of its bullet-triggered rows (M40.6). */
  weaponRows: Array<Map<Tier, number>>;
  slot: Array<number | null>;
}

const topSum = (xs: number[], n: number): number => [...xs].sort((a, b) => b - a).slice(0, Math.max(0, n)).reduce((a, x) => a + x, 0);

/**
 * The bound for P = `partial` (locks added) with every compatible candidate free to join. See `boundWith` for the general form.
 */
export function upperBound(dataset: Dataset, problem: Problem, partial: string[]): number {
  const prep = prepareBound(dataset, problem);
  const P = [...new Set([...problem.locked.map((l) => l.key), ...partial])];
  return boundWith(prep, P, compatible(problem, P));
}

/** Candidates that may still join P: not in P, no component or upgrade of an item in P, affordable on their own. */
export function compatible(problem: Problem, P: string[]): string[] {
  const owned = new Set(P);
  const deepOwned = new Set<string>();
  for (const k of P) for (const d of problem.byKey[k]?.componentsDeep ?? []) deepOwned.add(d);
  const left = problem.req.souls - P.reduce((a, k) => a + (problem.byKey[k]?.cost ?? 0), 0);
  return problem.candidates
    .filter((c) => !owned.has(c.key) && !deepOwned.has(c.key) && c.cost <= left && !c.componentsDeep.some((d) => owned.has(d)))
    .map((c) => c.key);
}

/**
 * M40: an upper bound on the measure of every feasible completion C of P with C ∖ P ⊆ R. −Infinity when no completion can
 * be feasible (slots, souls, the green quota, or the effective-health floor); +Infinity when a M40.1 precondition fails.
 * With `cutoff`, the tangent bound (M40.10) is skipped when the separable bound is already ≤ cutoff.
 */
export function boundWith(prep: BoundPrep, P: string[], R: string[], cutoff = -Infinity): number {
  if (!prep.ok) return Infinity;
  const { problem } = prep;
  const req = problem.req;
  const costP = P.reduce((a, k) => a + (prep.costOf.get(k) ?? 0), 0);
  const B = req.souls - costP;
  const K = problem.slots - P.length;
  if (B < 0 || K < 0) return -Infinity;
  const Rset = new Set(R.filter((k) => (prep.costOf.get(k) ?? Infinity) <= B));
  // green quota (spec 6.4): the cheapest remaining greens must fit the slots and the souls
  const need = Math.max(0, req.minGreen - P.filter((k) => prep.slotOf.get(k) === 'vitality').length);
  if (need > 0) {
    const g = [...Rset].filter((k) => prep.slotOf.get(k) === 'vitality').map((k) => prep.costOf.get(k)!).sort((a, b) => a - b);
    if (g.length < need || need > K || g.slice(0, need).reduce((a, c) => a + c, 0) > B) return -Infinity;
  }

  // M40.3: ingredient ceilings
  const room = roomFor(prep, P, Rset, B, K);
  if (!roomFeasible(room)) return -Infinity;
  const X = prep.ingredients.map(() => 0);
  for (const [i, v] of prep.abilityVec) X[i]! += v; // M56: what the abilities give, at their best reachable tiers
  for (const k of P) for (const [i, v] of prep.vec.get(k) ?? []) X[i]! += v;
  const member = (k: string): boolean => Rset.has(k);
  prep.perIngr.forEach((g, i) => {
    X[i]! += lpRoom(g.byRatio, g.byValue, member, room);
  });

  // M40.4: boosters
  const target = req.settings.target;
  const mods: Modifier[] = [];
  const spend: Record<ItemSlot, number> = { weapon: 0, spirit: 0, vitality: 0 };
  let n = 0;
  const mod = (g: Ingr, value: number, extra: Partial<Modifier> = {}): void => {
    mods.push({
      id: `bound_${n++}`, condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
      stat: g.stat, target: g.target, scope: g.scope, value: { const: value },
      ...(g.appliesTo !== undefined ? { appliesTo: g.appliesTo } : {}),
      ...extra,
    } as Modifier);
  };
  let ricX = 0;
  prep.ingredients.forEach((g, i) => {
    const x = X[i]!;
    if (!(x > 0)) return;
    switch (g.kind) {
      case 'spend': spend[g.slot!] += x; break;
      case 'sum': mod(g, x); break;
      case 'log': mod(g, (Math.exp(x) - 1) * 100); break;
      case 'shred': {
        // M8: one piece per scope when Σ ≤ 100 (combine(Σ) ≥ combine of the parts); pieces of 100 otherwise
        let left = x;
        while (left > EPS) { const p = Math.min(100, left); mod(g, -p); left -= p; }
        break;
      }
      case 'ric': ricX += x; break;
    }
  });
  if (ricX > 0) {
    const shredBullet = prep.ingredients.reduce((a, g, i) => a + (g.kind === 'shred' && g.stat === 'bullet_resist_shred' ? X[i]! : 0), 0);
    if (target.bulletResistPct < 0) {
      // M40.4 (M32): with a negative resist the proc form can lose to the normal hit; one shred piece of Σ ≤ 100 makes the
      // normal form ≥ both, so the chance is dropped. Past 100 there is no single piece: no bound.
      if (shredBullet > 100) return Infinity;
    } else {
      mod({ kind: 'ric', stat: 'bullet_resist_shred', target: 'enemy', scope: 'bullet', appliesTo: undefined }, 0, { resistIgnoreChance: { const: (1 - Math.exp(-ricX)) * 100 } });
    }
  }
  const booster = (slot: ItemSlot, withMods: boolean): Item => ({
    id: 900000 + SLOTS.indexOf(slot), key: `bound_booster_${slot}`, name: `Bound booster (${slot})`, slot, tier: 1,
    cost: spend[slot] as Item['cost'], activation: 'passive', components: [], isImbue: false, image: '/img/items/none.webp', description: null,
    sections: [], props: {}, modifiers: withMods ? mods : [], damage: [], conditions: withMods ? prep.slotDefs : [], modelStatus: 'curated', modelNotes: null,
  } as Item);
  const boosters = [booster('weapon', true), booster('spirit', false), booster('vitality', false)];
  const ds: Dataset = { ...prep.dsPlus, items: [...boosters, ...prep.dsPlus.items] };
  const boosterKeys = boosters.map((b) => b.key);
  const draft = (items: string[], abilities: Abilities): BuildInputDraft => ({
    heroKey: req.heroKey, boons: problem.boons, abilities, items, conditions: prep.conditions, combat: req.settings.combat, target,
  });

  // minEhp (spec 6.4): M39 is monotone in max health and resists, so the boosters' EHP is a ceiling
  if (req.minEhp !== undefined) {
    const e = effectiveHp(ds, draft(boosterKeys, ['locked', 'locked', 'locked', 'locked']), req.bulletShare).ehp;
    if (e < req.minEhp) return -Infinity;
  }

  // rows: P's and R's row items, in batches of 9 next to the 3 boosters (the engine keeps 12 items)
  const rowKeys = [...P.filter((k) => prep.rowItems.has(k)), ...[...Rset].filter((k) => prep.rowItems.has(k))];
  const batches: string[][] = [];
  for (let i = 0; i < rowKeys.length; i += 9) batches.push(rowKeys.slice(i, i + 9));
  if (batches.length === 0) batches.push([]);
  const reports: BuildReport[][] = batches.map((b) => computeTierVariants(ds, draft([...boosterKeys, ...b], prep.variants[0]!), prep.variants));

  // M40.1 (per node): a cooldown pushed to 0 or below at the ceilings would read as "one cast" in the engine, which is not a
  // ceiling for the completions with less cooldown reduction: no finite bound for this node (it is explored, never pruned)
  const sumX = (stat: StatKey): number => prep.ingredients.reduce((a, g, i) => a + (g.kind === 'sum' && g.stat === stat ? X[i]! : 0), 0);
  if (!cooldownsStayPositive(prep.cdChecks, reports[0]![0]!.stats.spirit_power.value, sumX('ability_cooldown_pct'), sumX('item_cooldown_pct'))) return Infinity;

  const ev = new Evaluator(prep, reports[0]!);
  const base = ev.base();
  const w = new Map<string, number>();
  batches.forEach((b, bi) => {
    for (const k of b) w.set(k, sane(ev.itemValue(k, reports[bi]!))); // NaN → +Infinity: never dropped from the knapsack
  });
  let fixed = 0;
  for (const k of P) fixed += w.get(k) ?? 0;
  const entries: Entry[] = [...Rset].filter((k) => (w.get(k) ?? 0) > 0).map((k) => ({ key: k, v: w.get(k)!, c: prep.costOf.get(k)! }));
  const free = knap(entries, room);
  // a NaN anywhere means no bound was established: +Infinity (never prunes), never a silent comparison that is false
  const separable = sane(base + fixed + free);
  // `cutoff`: a caller that only asks "can this beat cutoff?" gets the cheaper bound once it already answers no (still valid)
  if (req.measure.kind !== 'weapon' || separable <= cutoff) return separable;
  // M40.10: the tangent bound, where the weapon model applies; both are valid, so the smaller one is kept
  const fixedX = Float64Array.from(X);
  const rows = weaponRows(prep, fixedX);
  if (rows === null) return separable;
  return Math.min(separable, sane(tangentBound(prep, rows, P, [...Rset], B, K, fixedX)));
}

/** NaN → +Infinity: a value that is not a number is no bound at all. */
export const sane = (u: number): number => (Number.isNaN(u) ? Infinity : u);

/** Envelopes over one node's reports (variant v ↔ prep.variants[v]). */
class Evaluator {
  private readonly prep: BoundPrep;
  private readonly reps: BuildReport[];
  private readonly T: number;
  /** M43: the fight measure's build type (undefined: any; weapon and combo ignore it). */
  private readonly damage: MeasureSpec['damage'];
  readonly ab: AbilityView;
  private readonly weapon: DamageSourceResult | undefined;
  private readonly rps: number;
  private readonly hps: number;
  private readonly aMax: number;
  private readonly fireMax: number;
  private readonly itemCdPct: number;
  /** The node's ability cooldown % ceiling (the engine pass's own stat): M59's per-target cooldown reads it through a `cooldown` scale. */
  private readonly cdPct: number;

  constructor(prep: BoundPrep, reps: BuildReport[]) {
    this.prep = prep;
    const spec = prep.problem.req.measure;
    this.damage = spec.kind === 'fight' ? spec.damage : undefined;
    this.reps = reps;
    this.T = prep.window;
    const r0 = reps[0]!;
    this.weapon = r0.sources.find((s) => s.id === 'weapon');
    const hero = prep.hero;
    const w = hero.weapon;
    const sp = r0.stats.spirit_power.value;
    const ss = hero.spiritScaling;
    // M4 / A8 / A10 mirror: the firing rate at the bound's stats
    let rps = w.spin ? w.spin.roundsPerSecondAtMaxSpin : w.roundsPerSecond;
    if (ss.roundsPerSecond !== 0 && sp !== 0) rps += ss.roundsPerSecond * sp;
    const frp = r0.stats.fire_rate_pct.value;
    if (frp !== 0) rps *= 1 + frp / 100;
    this.rps = rps;
    const pellets = w.hitOnceAcrossAllBullets ? 1 : w.bulletsPerShot;
    this.hps = rps * pellets;
    this.itemCdPct = r0.stats.item_cooldown_pct.value;
    this.cdPct = r0.stats.ability_cooldown_pct.value;
    // M40.7 fight timeline ceilings
    const clip = r0.stats.clipSize.value;
    const pct = r0.stats.reload_time_pct.value;
    const A = (c: number): number => rps * fireSeconds(rps, c, reloadSeconds(w, c, pct), this.T);
    let aMax = A(clip);
    if (w.reloadSingle) for (let c = Math.min(prep.clipLow, clip); c <= clip; c++) aMax = Math.max(aMax, A(c));
    this.aMax = aMax;
    this.fireMax = Math.min(this.T, prep.rpsLow > 0 ? aMax / prep.rpsLow : this.T);
    this.ab = this.abilityView();
  }

  private abilityView(): AbilityView {
    const { prep } = this;
    const n = prep.abilities.length;
    const view: AbilityView = {
      perUse: Array.from({ length: n }, () => new Map()),
      combo: Array.from({ length: n }, () => new Map()),
      fight: Array.from({ length: n }, () => new Map()),
      maxHit: Array.from({ length: n }, () => new Map()),
      casts: Array.from({ length: n }, () => new Map()),
      weaponRows: Array.from({ length: n }, () => new Map()),
      slot: prep.abilities.map((a) => a?.slot ?? null),
    };
    prep.variants.forEach((v, vi) => {
      const t = v[0];
      if (t === 'locked' || t === undefined) return;
      const rep = this.reps[vi]!;
      prep.abilities.forEach((a, i) => {
        if (!a || !prep.affordable[i]!.includes(t)) return;
        const rows = rep.sources.filter((s) => s.origin.kind === 'ability' && s.origin.key === a.key);
        let pu = 0;
        let f = 0;
        let mh = 0;
        let cd: number | null = null;
        let charges: DamageSourceResult['charges'];
        for (const r of rows) {
          if (prep.castless.has(r.id)) continue; // M58: a bullet-triggered row (or one it fires) is no cast: counted below
          charges ??= r.charges;
          pu += Math.max(0, r.perUse ?? 0);
          // M43: each ability row at its build-type weight, so the tier maximisation runs on the weighted sums
          const p = a.damage.find((q) => `${a.key}.${q.id}` === r.id) as DamageProfile | undefined;
          if (this.weight('ability', p ?? null) > 0) f += this.castEnv(r, p);
          if (r.perHit.afterAmps > mh) mh = r.perHit.afterAmps;
          if (cd === null && r.cooldownSeconds !== null) cd = r.cooldownSeconds;
        }
        // M58: the ability's bullet-triggered rows at this tier, by the item-row envelopes (this variant's report only)
        let bw = 0;
        let bc = 0;
        let bf = 0;
        if (prep.abilityBullet) {
          const info = this.bulletInfo(a, t);
          if (info) {
            bw = this.weaponItem(info, rep);
            bc = this.comboItem(info, [rep]);
            bf = this.fightItem(info, [rep]);
          }
        }
        view.perUse[i]!.set(t, pu);
        view.weaponRows[i]!.set(t, bw);
        // M53: the combo casts an ability once per charge; the count at the node's bonus-charge ceiling is ≥ every completion's
        view.combo[i]!.set(t, pu * wholeCharges(charges?.count) + bc);
        view.fight[i]!.set(t, f + bf);
        view.maxHit[i]!.set(t, mh);
        view.casts[i]!.set(t, this.T > 0 ? castTimes({ cooldownSeconds: cd, charges }, this.T).length : 0);
      });
    });
    return view;
  }

  /** M58: an ability's bullet-triggered profiles at tier `t` as an owner the item envelopes can read; null when it has none. */
  private bulletInfo(a: Ability, t: Tier): RowItemInfo | null {
    const damage = (a.damage as DamageProfile[]).filter((p) => isBulletTriggered(p) && p.minTier <= t);
    if (damage.length === 0) return null;
    // no modifiers (D⁺ has none, and an extra cast is fenced by M40.1), only the profiles that count
    const item = { ...abilityAt(a, t), modifiers: [], damage } as unknown as Item;
    return { item, orig: new Map((a.damage as DamageProfile[]).map((p) => [p.id, p] as const)), origin: 'ability' };
  }

  /** M40.5: exact max over the valid tier sets of a sum that separates by ability. */
  private bestTierSum(val: Array<Map<Tier, number>>): number {
    let best = 0;
    for (const set of this.prep.problem.tierSets) {
      let s = 0;
      set.forEach((t, i) => {
        if (t !== 'locked') s += val[i]?.get(t) ?? 0;
      });
      if (s > best) best = s;
    }
    return best;
  }

  private maxOver(val: Array<Map<Tier, number>>, pick: (i: number) => boolean): number[] {
    return val.map((m, i) => (pick(i) ? Math.max(0, ...m.values()) : 0));
  }

  /**
   * M43 (A135): the fight row's weight under the measure's build type, from the engine's own classification (`deliveryOf`,
   * `deliveryWeight`): the same 0/1 weights `measure` applies. Rows are ≥ 0, so Σ weight × (row bound) ≥ Σ weight × (row).
   * A zero-weight term is skipped rather than multiplied (an infinite envelope × 0 would read NaN).
   */
  private weight(origin: 'weapon' | 'ability' | 'item', p: DamageProfile | null): 0 | 1 {
    return deliveryWeight(this.damage, deliveryOf(origin, p));
  }

  /** Weapon row and abilities (M40.6–M40.8). */
  base(): number {
    const kind = this.prep.problem.req.measure.kind;
    const w = this.weapon;
    // M40.6: M4 is monotone in every ingredient; M58: plus the abilities' bullet rows at their best tier set
    if (kind === 'weapon') return (w?.sustainedPerSecond ?? 0) + this.bestTierSum(this.ab.weaponRows);
    if (kind === 'combo') return this.bestTierSum(this.ab.combo);
    const pellets = this.prep.hero.weapon.hitOnceAcrossAllBullets ? 1 : this.prep.hero.weapon.bulletsPerShot;
    const weaponFight = this.weight('weapon', null) > 0 ? (w?.perHit.final ?? 0) * pellets * this.aMax : 0; // M40.7, M43
    return weaponFight + this.bestTierSum(this.ab.fight);
  }

  /**
   * M40.7: a cast row inside the window, with the DoT fraction replaced by min(perUse, rate × time left). A zone row (M42) spreads
   * its per-use damage over min(duration, stay), which can outrun its steady rate near the window's end: it takes perUse.
   */
  private castEnv(r: DamageSourceResult, p: DamageProfile | undefined): number {
    const T = this.T;
    if (!(T > 0)) return 0;
    if (r.profileKind === 'pulse' && r.durationSeconds === null && r.cooldownSeconds === null && r.perSecond !== null) return r.perSecond * T; // M30
    const perUse = r.perUse ?? 0;
    if (perUse <= 0) return 0;
    let rho = Infinity;
    if (r.durationSeconds !== null && r.durationSeconds > 0 && r.perSecond !== null && p !== undefined) {
      const steady = (p.kind === 'dot' && p.ramp === undefined) || p.kind === 'pulse' || (p.kind === 'percent_health' && !(p.of === 'current' && p.compounding === true));
      // Assumption the bound relies on: a zone toggle only ever raises damage (it is counted on for the whole fight here, which is
      // >= the blended real value); a zone condition that lowers damage would need the bound revisited.
      const zone = (p.kind === 'dot' || p.kind === 'pulse') && p.zone === true;
      if (steady && !zone) rho = r.perSecond;
    }
    let total = 0;
    for (const t of castTimes(r, T)) total += Math.min(perUse, rho * (T - t));
    return total;
  }

  private resolveHi(item: Item, ref: ValueRef): number {
    return hiOf(item, ref, this.prep.problem.boons, this.reps[0]!.stats.spirit_power.value);
  }

  private resolveLo(item: Item, ref: ValueRef): number {
    return loOf(item, ref, this.prep.problem.boons, this.reps[0]!.stats.spirit_power.value);
  }

  /** M18 item cooldown at the bound's item cooldown %, the smallest over the SP range. */
  private itemCd(item: Item, ref: ValueRef): number {
    const c = this.resolveLo(item, ref);
    return hasChargeUp(item) ? c : c * Math.max(0, 1 - this.itemCdPct / 100);
  }

  /** Uncapped proc rate per second while firing (A11, or M23's envelope with chance c / (1 − c)); M40.6. */
  private procRate(item: Item, p: Proc): { rate: number; perBullet: number; cd: number | null } {
    const chance = p.procChancePct === null ? 100 : Math.max(0, this.resolveHi(item, p.procChancePct));
    const cd = p.cooldown === null ? null : this.itemCd(item, p.cooldown);
    const hsr = p.trigger === 'headshot' ? this.prep.problem.req.settings.combat.headshotRate : 1;
    let ch = chance / 100;
    let cdCap = true;
    if (p.rateModel === 'page_chain' && cd !== null && cd > 0 && chance > 0) ({ perBullet: ch, cdCap } = pageChainEnvelope(chance)); // M23
    const perBullet = hsr * ch;
    let rate = this.hps * perBullet;
    const capCd = cdCap && cd !== null && cd > 0 ? cd : null;
    if (capCd !== null) rate = Math.min(rate, 1 / capCd);
    // M23: the tighter rate ceiling (both are valid: the smaller is kept)
    if (p.rateModel === 'page_chain' && cd !== null && cd > 0 && chance > 0) rate = Math.min(rate, pageChainRateCeil(this.hps * hsr, chance, cd));
    return { rate, perBullet, cd: capCd };
  }

  private slotWanted(item: Item): number | null {
    let id: string | null = null;
    for (const m of item.modifiers) if (m.appliesTo?.kind === 'slot_condition') { id = m.appliesTo.condition; break; }
    if (id === null) id = item.conditions.find((c) => c.kind === 'ability_slot')?.id ?? null;
    if (id === null) return null;
    return slotValue(item.conditions.find((c) => c.id === id), this.prep.problem);
  }

  /** M40.8 (M22): an ability-triggered %-of-hit proc scaled from the engine's first hit to the largest hit any tier allows. */
  private hitRatio(item: Item, rep: BuildReport, vi: number): number {
    const slot = this.slotWanted(item);
    void vi;
    const first = rep.sources.find((x) => x.origin.kind === 'ability' && !this.prep.castless.has(x.id) && x.perHit.afterAmps > 0 && (slot === null || x.origin.slot === slot));
    const maxHit = Math.max(0, ...this.ab.maxHit.flatMap((m, i) => (slot === null || this.ab.slot[i] === slot ? [...m.values()] : [])));
    if (maxHit <= 0) return 0;
    if (!first || !(first.perHit.afterAmps > 0)) return NaN;
    return maxHit / first.perHit.afterAmps;
  }

  /** The value of one row item's rows for this measure, an upper bound over every completion and tier set. */
  itemValue(key: string, reps: BuildReport[]): number {
    const info = this.prep.rowItems.get(key);
    if (!info) return 0;
    const kind = this.prep.problem.req.measure.kind;
    if (kind === 'weapon') return this.weaponItem(info, reps[0]!);
    if (kind === 'combo') return this.comboItem(info, reps);
    return this.fightItem(info, reps);
  }

  private rowsOf(rep: BuildReport, key: string): Map<string, DamageSourceResult> {
    return new Map(rep.sources.filter((s) => (s.origin.kind === 'item' || s.origin.kind === 'ability') && s.origin.key === key).map((s) => [s.id, s] as const));
  }

  private nestedUse(info: RowItemInfo, rows: Map<string, DamageSourceResult>, p: Proc): number {
    let n = 0;
    for (const id of p.onTrigger ?? []) n += Math.max(0, rows.get(`${info.item.key}.${id}`)?.perUse ?? 0);
    return n;
  }

  /**
   * M59: a build-up's per-target cooldown at its smallest over every completion, null when there is none. The prop's affine part at the
   * larger end of the spirit range that makes it smallest (M40.1: spirit coefficient ≤ 0), times 1 − coef × cooldown%/100 for each
   * `cooldown` scale it carries at the node's ability cooldown % ceiling (the engine multiplies by the real, smaller, percent; M40.1 keeps every
   * factor positive: `cooldownsStayPositive`). Ability cooldown reduction does not cut a prop with no such scale, nor item cooldown reduction.
   */
  private buildUpCd(item: Item, p: DamageProfile): number | null {
    if (p.kind !== 'build_up' || p.cooldown == null) return null;
    let c = this.resolveLo(item, p.cooldown);
    if ('prop' in p.cooldown) for (const sc of item.props[p.cooldown.prop]?.value.scales ?? []) if (sc.type === 'cooldown') c *= Math.max(0, 1 - (sc.coef * this.cdPct) / 100);
    return c > 0 ? c : null;
  }

  /** M40.6: weapon measure: Σ over the item's bullet and headshot procs and build-ups of a monotone sustained envelope. */
  private weaponItem(info: RowItemInfo, rep: BuildReport): number {
    const rows = this.rowsOf(rep, info.item.key);
    const w = this.weapon;
    const hpsSus = w && w.perSecond ? this.hps * ((w.sustainedPerSecond ?? w.perSecond) / w.perSecond) : this.hps;
    let total = 0;
    for (const p of info.item.damage as DamageProfile[]) {
      const row = rows.get(`${info.item.key}.${p.id}`);
      if (!row) continue;
      if (p.kind === 'on_hit_proc' && (p.trigger === 'bullet' || p.trigger === 'headshot')) {
        const dmg = (p.extraTargetsOnly === true ? 0 : row.perHit.final) + this.nestedUse(info, rows, p);
        const { rate } = this.procRate(info.item, p);
        const steady = rate * dmg; // A24's cap dropped
        total += p.magazineLimited === true && row.sustainedPerSecond !== null ? row.sustainedPerSecond : steady;
      } else if (p.kind === 'build_up') {
        const trig = rows.get(`${info.item.key}.${p.onTrigger}`);
        if (!trig || row.shotsToTrigger === null || row.shotsToTrigger <= 0) continue;
        if (p.refreshOnHit === true) total += Math.max(0, trig.perSecond ?? 0); // M37 uptime ≤ 1
        else {
          // M59: the trigger rate is also at most 1 / cooldown (A24's cap dropped)
          const cd = this.buildUpCd(info.item, p);
          total += Math.min(hpsSus / row.shotsToTrigger, cd !== null ? 1 / cd : Infinity) * Math.max(0, trig.perUse ?? 0);
        }
      }
    }
    return total;
  }

  /** Rows reached through a proc's or build-up's `onTrigger`: counted through their parent. */
  private viaTrigger(info: RowItemInfo): Set<string> {
    const s = new Set<string>();
    for (const p of info.item.damage as DamageProfile[]) {
      if (p.kind === 'on_hit_proc') for (const id of p.onTrigger ?? []) s.add(id);
      else if (p.kind === 'build_up') s.add(p.onTrigger);
    }
    return s;
  }

  /** Count ceiling for a formerly counted ability-damage proc (M27/M34/M36) in the combo. */
  private countCeil(item: Item, p: DamageProfile): number {
    const o = p.kind === 'on_hit_proc' ? p : null;
    if (!o || o.trigger !== 'ability_damage') return 1;
    if (o.ultimateOnly === true || o.accumulate !== undefined || o.minTriggerDamage == null) return 1;
    const limited = o.cooldown !== null || hasChargeUp(item);
    return limited ? 1 : Math.min(this.prep.problem.unlocks, this.prep.abilities.length);
  }

  /** Per-fire damage of an ability-damage proc (its hit, × the %-of-hit ratio, plus nested rows), as the max over variants. */
  private procFire(info: RowItemInfo, p: Proc, reps: BuildReport[]): number {
    let best = 0;
    reps.forEach((rep, vi) => {
      const rows = this.rowsOf(rep, info.item.key);
      const row = rows.get(`${info.item.key}.${p.id}`);
      if (!row) return;
      let hit = row.perHit.final;
      if (p.trigger === 'ability_damage' && p.amountPctOfHit != null && p.amountPctOf !== 'base_bullet') {
        const ratio = this.hitRatio(info.item, rep, vi);
        if (Number.isNaN(ratio)) return; // this variant has no triggering hit; another one does
        hit = row.perHit.final * ratio;
      }
      best = Math.max(best, Math.max(0, hit) + this.nestedUse(info, rows, p));
    });
    return best;
  }

  private extraCastEnv(item: Item, m: Modifier, useFight: boolean): number {
    // in a fight a stored ramp counts at min(cap, max) (M38 averages it; M40.2), as in the bound's engine pass
    const st = condState(m.condition === null ? undefined : item.conditions.find((c) => c.id === m.condition) ?? this.prep.dataset.globalConditions.find((c) => c.id === m.condition), item, this.prep.problem, this.reps[0]!.stats.spirit_power.value, useFight);
    if (m.condition !== null && !st.on) return 0;
    const a = m.appliesTo;
    let slotOk: (s: number | null) => boolean = () => true;
    if (a?.kind === 'ultimate') slotOk = (s) => s === 4;
    else if (a?.kind === 'not_ultimate') slotOk = (s) => s !== null && s < 4;
    else if (a?.kind === 'slot_condition') {
      const sv = slotValue(item.conditions.find((c) => c.id === a.condition), this.prep.problem);
      slotOk = (s) => s === sv;
    }
    const perAbility = this.maxOver(this.ab.perUse, (i) => slotOk(this.ab.slot[i] ?? null));
    const extra = topSum(perAbility, this.prep.problem.unlocks);
    if (!useFight) return extra;
    const cdRef: ValueRef | null = 'AbilityCooldown' in item.props ? { prop: 'AbilityCooldown' } : null;
    const cd = cdRef ? (hasChargeUp(item) ? this.resolveLo(item, cdRef) : this.itemCd(item, cdRef)) : null;
    return extra * castCount(cd !== null && cd > 0 ? cd : null, this.T);
  }

  /** M40.8: combo value of an item's rows. */
  private comboItem(info: RowItemInfo, reps: BuildReport[]): number {
    const via = this.viaTrigger(info);
    const rows = this.rowsOf(reps[0]!, info.item.key);
    let total = 0;
    for (const p of info.item.damage as DamageProfile[]) {
      if (via.has(p.id)) continue;
      const orig = info.orig.get(p.id) ?? p;
      if (p.kind === 'on_hit_proc') {
        if (!rows.has(`${info.item.key}.${p.id}`)) continue;
        // M15: an uncounted proc adds its hit once; M26 adds its nested rows once
        total += this.procFire(info, p, reps) * this.countCeil(info.item, orig);
      } else if (p.kind !== 'build_up') {
        total += Math.max(0, rows.get(`${info.item.key}.${p.id}`)?.perUse ?? 0);
      }
    }
    for (const m of info.item.modifiers) if (m.extraCast === true) total += this.extraCastEnv(info.item, m, false);
    return total;
  }

  /** M40.7: fight value of an item's rows. */
  private fightItem(info: RowItemInfo, reps: BuildReport[]): number {
    const via = this.viaTrigger(info);
    const rows = this.rowsOf(reps[0]!, info.item.key);
    const pellets = this.prep.hero.weapon.hitOnceAcrossAllBullets ? 1 : this.prep.hero.weapon.bulletsPerShot;
    let total = 0;
    for (const p of info.item.damage as DamageProfile[]) {
      if (via.has(p.id)) continue;
      const row = rows.get(`${info.item.key}.${p.id}`);
      if (!row) continue;
      const orig = info.orig.get(p.id) ?? p;
      // M43: the row's build-type weight; its nested rows (onTrigger) follow it (they are counted through it, `via`)
      if (this.weight(info.origin ?? 'item', p) === 0) continue;
      if (p.kind === 'on_hit_proc') {
        if (p.trigger === 'melee') continue; // no fight model
        if (p.trigger === 'bullet' || p.trigger === 'headshot') {
          const dmg = (p.extraTargetsOnly === true ? 0 : row.perHit.final) + this.nestedUse(info, rows, p);
          const { perBullet, cd } = this.procRate(info.item, p);
          // procs while firing: min(per-bullet chance × bullets fired, firing seconds ÷ cooldown)
          let env = Math.min(perBullet * pellets * this.aMax, cd !== null ? this.fireMax / cd : Infinity) * dmg;
          if (p.magazineLimited === true) {
            const perUse = row.perUse ?? 0;
            const period = row.sustainedPerSecond !== null && row.sustainedPerSecond > 0 && perUse > 0 ? perUse / row.sustainedPerSecond : null;
            env = Math.min(env, perUse * castCount(period, this.T));
          }
          total += Math.max(0, env);
          continue;
        }
        // ability_damage: fires ≤ min(casts of the abilities that may trigger it, the proc's period cap). A once-per-combo proc
        // (M34 accumulate) repeats only once per cooldown of its slowest ability (M53: 0, c, 2c, …), never more often than that
        // ability's charged casts, which `casts` already counts (at the ceilings, M40.7), so the larger count stays an upper bound
        const o = orig as Proc;
        const allowed = (i: number): boolean => (o.ultimateOnly === true ? this.ab.slot[i] === 4 : true);
        const casts = topSum(this.maxOver(this.ab.casts, allowed), this.prep.problem.unlocks);
        const period = this.procPeriod(info.item, o);
        const cap = period === null ? Infinity : period === Infinity ? 1 : Math.floor(this.T / Math.max(period - 1e-9, 1e-9)) + 1;
        total += Math.min(casts, cap) * this.procFire(info, p, reps);
        continue;
      }
      if (p.kind === 'build_up') {
        const trig = rows.get(`${info.item.key}.${p.onTrigger}`);
        if (!trig || row.shotsToTrigger === null || row.shotsToTrigger <= 0) continue;
        if (p.refreshOnHit === true) total += Math.max(0, trig.perSecond ?? 0) * this.fireMax;
        else {
          // M59: with a cooldown the triggers are also at most one per cooldown from the start: castTimes' count (ceil(T / cooldown))
          const cd = this.buildUpCd(info.item, p);
          total += Math.min((pellets * this.aMax) / row.shotsToTrigger, cd !== null ? castCount(cd, this.T) : Infinity) * Math.max(0, trig.perUse ?? 0);
        }
        continue;
      }
      total += this.castEnv(row, p);
    }
    // M43: an extra cast (M31) is a row of its own with no profile: spirit by delivery
    if (this.weight('item', null) > 0) for (const m of info.item.modifiers) if (m.extraCast === true) total += this.extraCastEnv(info.item, m, true);
    return total;
  }

  /** M38 procPeriod with the original (counted) profile, at the smallest cooldown the bound allows; null = no limit. */
  private procPeriod(item: Item, p: Proc): number | null {
    const chargeUp = hasChargeUp(item);
    const limited = p.minTriggerDamage != null && p.accumulate === undefined && (p.cooldown !== null || chargeUp);
    let period: number | null = null;
    if (p.cooldown !== null) {
      const c = this.resolveLo(item, p.cooldown);
      const r = chargeUp ? c : c * Math.max(0, 1 - this.itemCdPct / 100);
      if (r > 0) period = r;
    }
    if (period === null && chargeUp) {
      const c = this.resolveLo(item, { prop: 'AbilityChargeUpTime' });
      if (c > 0) period = c;
    }
    return period === null && limited ? Infinity : period;
  }
}

// ───────────────────────── M40.10 tangent bound (weapon measure) ─────────────────────────
//
// For the weapon measure every row the measure sums is bounded by exp(ℓ(x)), where x is the ingredient vector (M40.2) and ℓ is
// concave in x. A concave ℓ lies below each of its tangent planes, so for any point x0, ℓ(x(C)) ≤ ℓ(x0) + g·(x(C) − x0) with g a
// supergradient at x0. x(C) = x_P + Σ_{i ∈ C∖P} aᵢ is linear in the item choice, so the largest right-hand side over the
// completions is at most ℓ(x0) + g·(x_P − x0) + LP(g·aᵢ), the M40.3 knapsack relaxation with item values g·aᵢ. Any x0 gives a
// valid bound; a few Frank-Wolfe steps move x0 towards the relaxed optimum, and the smallest bound found is kept.

/** Upper concave hull of an investment table (M11) as breakpoints: bonus(spend) ≤ hull(spend) for every spend ≥ 0. */
function concaveHull(steps: Dataset['investment']['weapon']): Array<[number, number]> {
  const pts: Array<[number, number]> = [[0, 0], ...[...steps].sort((a, b) => a.threshold - b.threshold).map((s) => [s.threshold, s.bonus] as [number, number])];
  const hull: Array<[number, number]> = [];
  for (const p of pts) {
    while (hull.length >= 2) {
      const [a, b] = [hull[hull.length - 2]!, hull[hull.length - 1]!];
      // drop b when it lies on or below the segment a → p
      if ((b[1] - a[1]) * (p[0] - a[0]) <= (p[1] - a[1]) * (b[0] - a[0])) hull.pop();
      else break;
    }
    hull.push(p);
  }
  return hull; // flat after the last breakpoint
}

/** Value and supergradient (slope of the segment to the right, 0 past the end) of a concave hull at s. */
function hullAt(hull: ReadonlyArray<[number, number]>, s: number): [number, number] {
  for (let i = 0; i + 1 < hull.length; i++) {
    const [x0, y0] = hull[i]!;
    const [x1, y1] = hull[i + 1]!;
    if (s < x1) {
      const slope = (y1 - y0) / (x1 - x0);
      return [y0 + slope * (Math.max(s, x0) - x0), slope];
    }
  }
  return [hull[hull.length - 1]![1], 0];
}

/** log(α + Σ βₖxₖ + Σ γⱼ hullⱼ(x_sⱼ)): concave (log of a concave positive function), β, γ ≥ 0. */
interface GenLog { alpha: number; lin: Array<[number, number]>; hulls: Array<[number, number, ReadonlyArray<[number, number]>]> }

function genLog(t: GenLog, x: Float64Array, grad: Float64Array | null, scale = 1): number {
  let v = t.alpha;
  for (const [k, b] of t.lin) v += b * x[k]!;
  const hs: number[] = [];
  for (const [k, c, h] of t.hulls) {
    const [hv, hs1] = hullAt(h, x[k]!);
    v += c * hv;
    hs.push(hs1);
  }
  if (!(v > 0)) return -Infinity;
  if (grad) {
    for (const [k, b] of t.lin) grad[k]! += (scale * b) / v;
    t.hulls.forEach(([k, c], j) => { grad[k]! += (scale * c * hs[j]!) / v; });
  }
  return Math.log(v);
}

/** A row's log-model: a constant plus concave pieces, each adding its value and supergradient. */
type Piece = (x: Float64Array, grad: Float64Array | null) => number;
interface LogRow { c: number; pieces: Piece[]; /** The item the row belongs to (its rows exist only if it is owned), or null. */ item: string | null }

function evalRow(r: LogRow, x: Float64Array, grad: Float64Array | null): number {
  let v = r.c;
  for (const p of r.pieces) v += p(x, grad);
  return v;
}

const lin = (alpha: number, terms: Array<[number, number]>): GenLog => ({ alpha, lin: terms, hulls: [] });

/** Weapon-measure row models for a node. `fixed` holds the node ceilings of the ingredients held constant (reload, item cooldown, SP %). */
export function weaponRows(prep: BoundPrep, fixed: Float64Array): LogRow[] | null {
  const { problem, hero, dataset } = prep;
  const req = problem.req;
  const s = req.settings;
  const ing = prep.ingredients;
  const find = (pred: (g: Ingr) => boolean): number[] => ing.flatMap((g, i) => (pred(g) ? [i] : []));
  const sumOf = (stat: StatKey): number[] => find((g) => g.kind === 'sum' && g.stat === stat && g.target === 'self' && g.appliesTo === undefined);
  const scopeOk = (scope: Scope, type: 'bullet' | 'spirit' | 'pure'): boolean => scope === 'all' || (type !== 'pure' && (scope === type || (scope === 'weapon' && type === 'bullet')));
  const ones = (ks: number[], b = 1): Array<[number, number]> => ks.map((k) => [k, b]);
  const fixedSum = (ks: number[]): number => ks.reduce((a, k) => a + fixed[k]!, 0);

  const iWd = sumOf('weapon_damage_pct');
  const iFr = sumOf('fire_rate_pct');
  const iCp = sumOf('clip_size_pct');
  const iCf = sumOf('clip_size_flat');
  const iCb = sumOf('crit_bonus_scale_pct');
  const iSp = sumOf('spirit_power');
  const iDur = sumOf('ability_duration_pct');
  if (prep.abilityBullet) return null; // M58: an ability's bullet rows are in the separable bound only (no tangent model for them)
  if (sumOf('flat_weapon_damage').length > 0) return null; // M3's flat part is not in this model (no item has it today)
  const spend = (slot: ItemSlot): number => find((g) => g.kind === 'spend' && g.slot === slot)[0] ?? -1;
  const hullW = concaveHull(dataset.investment.weapon);
  const hullS = concaveHull(dataset.investment.spirit);
  // held at the node's ceilings (the model is non-decreasing in each, so the ceiling is optimistic)
  const reloadPct = fixedSum(sumOf('reload_time_pct'));
  const itemCdPct = fixedSum(sumOf('item_cooldown_pct'));
  const spPctFactor = Math.exp(fixedSum(find((g) => g.kind === 'log' && g.stat === 'spirit_power_pct' && g.appliesTo === undefined)));

  // SP(x) = P̄ × (perBoon × boons + Σ flat SP + spirit investment hull(spend))  (M2, M11)
  const spGen = (alpha0: number, coef: number): GenLog => ({
    alpha: alpha0 + coef * spPctFactor * hero.perBoon.spiritPower * problem.boons,
    lin: ones(iSp, coef * spPctFactor),
    hulls: spend('spirit') >= 0 && coef !== 0 ? [[spend('spirit'), coef * spPctFactor, hullS]] : [],
  });
  // the node's spirit power ceiling: SP(x) is non-decreasing in x and `fixed` ≥ x(C) for every completion C. Props that are
  // constants in this model are taken at their optimistic end over [0, spHi] (largest damage input, smallest cooldown).
  const spHi = Math.max(0, Math.exp(genLog(spGen(0, 1), fixed, null)));

  // mitigation pieces (M9, M6, M7, M8, M32) for one hit type
  const addIdx = (type: 'bullet' | 'spirit' | 'pure'): number[] => find((g) => g.kind === 'sum' && g.stat === 'amp_additive' && g.target === 'enemy' && g.appliesTo === undefined && scopeOk(g.scope, type));
  const multIdx = (type: 'bullet' | 'spirit'): number[] => find((g) => g.kind === 'log' && (g.stat === 'amp_multiplicative' || g.stat === 'amp_instance') && g.target === 'enemy' && g.appliesTo === undefined && scopeOk(g.scope, type));
  const shredIdx = (type: 'bullet' | 'spirit'): number[] => find((g) => g.kind === 'shred' && g.stat === (type === 'spirit' ? 'spirit_resist_shred' : 'bullet_resist_shred') && g.appliesTo === undefined && scopeOk(g.scope, type));
  const iRic = find((g) => g.kind === 'ric');
  const parried = (() => {
    const raw = s.conditions['global.target_parried'];
    const def = dataset.globalConditions.find((c) => c.id === 'global.target_parried');
    return raw === undefined ? def?.kind === 'toggle' && def.default : raw === true || (typeof raw === 'number' && raw > 0);
  })();
  const noFalloff = hero.key === 'hero_fencer' || hero.key === 'hero_necro'; // M6 (mirror of the engine's NO_FALLOFF)
  const falloff = noFalloff ? 1 : falloffScale(hero.weapon.falloff, s.combat.distanceMeters);
  const hsr = s.combat.headshotRate;
  const critPiece = (bonus: number): Piece => {
    // M7 + A9: 1 + hsr × bonus × (1 + (hero + CB)/100) × (1 − critReduction/100), affine in CB
    const q = 1 - s.target.critReductionPct / 100;
    const k = hsr * bonus * q;
    const alpha = 1 + k * (1 + hero.base.critDamageBonusPct / 100);
    if (k <= 0) return () => Math.log(Math.max(alpha, 1 + hsr * bonus * q * (1 + hero.base.critDamageBonusPct / 100))); // CB cannot help: its value at CB = 0
    const g = lin(alpha, ones(iCb, k / 100));
    return (x, grad) => genLog(g, x, grad);
  };
  const mitigation = (type: 'bullet' | 'spirit' | 'pure', p: { additiveAmpsApply: boolean; ignoresAmps?: boolean | undefined; ignoresResist?: boolean | undefined; falloff: boolean; canCrit: boolean; critBonus: number }, ampsInHit: boolean): { c: number; pieces: Piece[] } => {
    const pieces: Piece[] = [];
    let c = 0;
    const noAmps = p.ignoresAmps === true || ampsInHit;
    if (!noAmps && p.additiveAmpsApply) { const g = lin(1, ones(addIdx(type), 1 / 100)); pieces.push((x, grad) => genLog(g, x, grad)); }
    if (!noAmps && type !== 'pure') {
      const m = multIdx(type);
      pieces.push((x, grad) => { let v = 0; for (const k of m) { v += x[k]!; if (grad) grad[k]! += 1; } return v; });
      if (parried) c += Math.log(1.25);
    }
    if (p.falloff) c += Math.log(Math.max(falloff, 1e-300));
    if (p.canCrit && hsr > 0) pieces.push(critPiece(p.critBonus));
    if (type !== 'pure' && p.ignoresResist !== true) {
      const rho = (type === 'spirit' ? s.target.spiritResistPct : s.target.bulletResistPct) / 100;
      const sh = shredIdx(type);
      const ric = type === 'bullet' && rho >= 0 ? iRic : [];
      // M8 (shred combines to at most its sum) and M32 (A27 blend): taken ≤ 1 + S/100 − ρ·e^(−Y) for ρ ≥ 0, else 1 − ρ + S/100
      pieces.push((x, grad) => {
        let S = 0;
        for (const k of sh) S += x[k]!;
        let Y = 0;
        for (const k of ric) Y += x[k]!;
        const e = ric.length > 0 && rho >= 0 ? rho * Math.exp(-Y) : rho;
        const v = 1 + S / 100 - e;
        if (!(v > 0)) return -Infinity;
        if (grad) {
          for (const k of sh) grad[k]! += 1 / 100 / v;
          if (ric.length > 0 && rho >= 0) for (const k of ric) grad[k]! += e / v;
        }
        return Math.log(v);
      });
    }
    return { c, pieces };
  };

  // ── weapon row (M3, M4) ──
  const w = hero.weapon;
  const ss = hero.spiritScaling;
  const pellets = w.hitOnceAcrossAllBullets ? 1 : w.bulletsPerShot;
  const b0 = spGen(w.bulletDamage + hero.perBoon.bulletDamage * problem.boons, ss.bulletDamage);
  const wdGen: GenLog = { alpha: 1, lin: ones(iWd, 1 / 100), hulls: spend('weapon') >= 0 ? [[spend('weapon'), 1 / 100, hullW]] : [] };
  const r0 = spGen(w.spin ? w.spin.roundsPerSecondAtMaxSpin : w.roundsPerSecond, ss.roundsPerSecond);
  // fire rate %: items, plus the hero's fire rate % spirit scaling when it has no rounds-per-second scaling (A8, as the engine)
  const frSp = ss.fireRatePct !== 0 && ss.roundsPerSecond === 0 ? spGen(0, ss.fireRatePct / 100) : null;
  const frGen: GenLog = frSp
    ? { alpha: 1 + frSp.alpha, lin: [...ones(iFr, 1 / 100), ...frSp.lin], hulls: frSp.hulls }
    : lin(1, ones(iFr, 1 / 100));
  const c0 = w.clipSize;
  // clip without the floor; with spirit clip scaling, c̃(1+CP)+CF ≤ c̃(1+CP)(1+CF/c0) because c̃(1+CP) ≥ c0
  const clipPieces: GenLog[] = ss.clipSize === 0
    ? [lin(c0 + 1e-6, [...ones(iCp, c0 / 100), ...ones(iCf, 1)])]
    : [spGen(c0 + 1e-6, ss.clipSize), lin(1, ones(iCp, 1 / 100)), lin(1, ones(iCf, 1 / c0))];
  // M16: reload × max(0, 1 − ρ/100) with ρ = Σ reload % ≤ ρ̂ (the node ceiling). log(1 − ρ/100) is concave, so on [0, ρ̂] it
  // lies above its chord κρ, κ = log(1 − ρ̂/100)/ρ̂: e^(κρ) ≤ the real factor, a smaller reload, an optimistic rate. With
  // ρ̂ ≥ 100 the factor can reach 0: no reload at all (the old ceiling treatment).
  const iRel = sumOf('reload_time_pct');
  const relZero = reloadPct >= 100;
  const kappa = relZero || reloadPct <= 0 ? 0 : Math.log(1 - reloadPct / 100) / reloadPct;
  const uOf = (x: Float64Array, gu: Float64Array | null): number => genLog(r0, x, gu) + genLog(frGen, x, gu);
  const vOf = (x: Float64Array, gv: Float64Array | null): number => clipPieces.reduce((a, g) => a + genLog(g, x, gv), 0);
  /**
   * log of rounds per second over the reload cycle: −log(e^(−u) + d̄ e^(κρ − v) + t̄ e^(κρ)). Every exponent is convex (u, v
   * concave, κρ linear), so the log-sum-exp is convex and its negative concave; non-decreasing in u, v and ρ (κ ≤ 0).
   */
  const sustainedPiece: Piece = (x, grad) => {
    const n = x.length;
    const gu = grad ? new Float64Array(n) : null;
    const gv = grad ? new Float64Array(n) : null;
    const u = uOf(x, gu);
    const v = vOf(x, gv);
    let rho = 0;
    for (const k of iRel) rho += x[k]!;
    const m = relZero ? 0 : Math.exp(kappa * rho);
    const per = (w.reloadSingle ? w.reloadDelay : w.reloadTime + w.reloadDelay) * m; // × 1/c
    const flat = (w.reloadSingle ? w.reloadTime : 0) * m;
    const a = Math.exp(-u);
    const b = per * Math.exp(-v);
    const h = a + b + flat;
    if (grad && gu && gv) {
      for (let k = 0; k < n; k++) grad[k]! += (a * gu[k]! + b * gv[k]!) / h;
      for (const k of iRel) grad[k]! += (-kappa * (b + flat)) / h;
    }
    return -Math.log(h);
  };
  const rowsOut: LogRow[] = [];
  {
    const mit = mitigation('bullet', { additiveAmpsApply: true, falloff: true, canCrit: w.canCrit, critBonus: 0.65 }, false);
    rowsOut.push({
      c: Math.log(pellets) + mit.c,
      pieces: [(x, g) => genLog(b0, x, g), (x, g) => genLog(wdGen, x, g), ...mit.pieces, sustainedPiece],
      item: null,
    });
  }

  // ── bullet and headshot procs, build-ups (M15, M22, M23, M26, M35, M37, A11) ──
  const hpsPiece: Piece = (x, grad) => uOf(x, grad) + Math.log(pellets);
  for (const [key, info] of prep.rowItems) {
    const it = info.item;
    const boons = problem.boons;
    const affine = (ref: ValueRef): GenLog => {
      // M1 for an item prop: b + k·SP, k ≥ 0 (M40.1); SP(x) as above
      const b = resolveItem(it, ref, 0, boons);
      const k = resolveItem(it, ref, 1, boons) - b;
      return spGen(b, k);
    };
    const chargeUp = hasChargeUp(it);
    const hi = (ref: ValueRef): number => hiOf(it, ref, boons, spHi); // a damage input at its largest over [0, spHi]
    const cdLo = (ref: ValueRef): number => {
      // smallest cooldown: its smallest value over [0, spHi] (M40.1 lets spirit power only shorten it), item cooldown % at its
      // ceiling (M18); `cooldownsStayPositive` has already ruled out a node where it could reach 0
      const c0r = loOf(it, ref, boons, spHi);
      return chargeUp ? c0r : c0r * Math.max(0, 1 - itemCdPct / 100);
    };
    const rows = info.item.damage as DamageProfile[];
    const active = (p: DamageProfile): boolean => {
      if (p.minTier > 0) return false;
      if (p.condition === null) return true;
      const def = it.conditions.find((c) => c.id === p.condition) ?? dataset.globalConditions.find((c) => c.id === p.condition);
      return condState(def, it, problem, spHi, req.measure.kind === 'fight').on;
    };
    const dur = (ref: ValueRef): Piece[] => {
      // M29: duration (affine in SP, slope ≥ 0 by M40.1) × (1 + duration %/100); items carry no duration scale of their own
      const g1 = affine(ref);
      const g2 = lin(1, ones(iDur, 1 / 100));
      return [(x, g) => genLog(g1, x, g), (x, g) => genLog(g2, x, g)];
    };
    /** log of a nested or triggered profile's per-use damage (and per-second for DoT-like ones), as pieces. */
    const profileLog = (p: DamageProfile, what: 'perUse' | 'perSecond'): { c: number; pieces: Piece[] } | null => {
      const type = p.damageType === 'melee' ? null : p.damageType;
      if (type === null) return null;
      const critBonus = p.critBonusPct ? Math.max(hi(p.critBonusPct), 0) / 100 : 0.65;
      const mit = mitigation(type, { ...p, critBonus }, false);
      switch (p.kind) {
        case 'instant': {
          if (what === 'perSecond') return null;
          const hits = affine(p.hits); // hits ≥ 0 rise with SP (M40.1)
          return { c: mit.c, pieces: [(x, g) => genLog(affine(p.amount), x, g), (x, g) => genLog(hits, x, g), ...mit.pieces] };
        }
        case 'dot': {
          // per second = dps; per use ≤ dps × duration (A5 floor dropped); a ramp is bounded by its cap
          const dpsRef = p.ramp ? null : p.dps;
          const dpsPieces: Piece[] = dpsRef ? [(x, g) => genLog(affine(dpsRef), x, g)] : [(x, g) => genLog(affine((p as { ramp: { cap: ValueRef } }).ramp.cap), x, g)];
          const pieces = [...dpsPieces, ...mit.pieces];
          if (what === 'perUse') pieces.push(...dur(p.duration));
          return { c: mit.c, pieces };
        }
        case 'percent_health': {
          const t = s.target;
          const base = p.of === 'max' ? t.maxHealth : (t.maxHealth * t.currentHealthPct) / 100;
          const pieces: Piece[] = [(x, g) => genLog(affine(p.percentPerSecond), x, g), ...mit.pieces];
          if (what === 'perUse') {
            if (p.compounding === true && p.of === 'current') return null;
            pieces.push(...dur(p.duration));
          }
          return { c: mit.c + Math.log(Math.max(base, 1e-300) / 100), pieces };
        }
        case 'pulse': {
          const iv = resolveItem(it, p.interval, 0, boons);
          if (!(iv > 0)) return null;
          const pieces: Piece[] = [(x, g) => genLog(affine(p.perPulse), x, g), ...mit.pieces];
          if (what === 'perUse') {
            if (p.duration === undefined || p.duration === null) return { c: mit.c, pieces };
            pieces.push(...dur(p.duration));
          }
          return { c: mit.c - Math.log(iv), pieces };
        }
        default:
          return null;
      }
    };
    for (const p of rows) {
      if (!active(p)) continue;
      if (p.kind === 'build_up') {
        const trig = rows.find((q) => q.id === p.onTrigger);
        if (!trig || !active(trig)) continue;
        if (p.refreshOnHit === true) {
          // M37: uptime ≤ 1, so the triggered row's per-second damage
          const m = profileLog(trig, 'perSecond');
          if (!m) return null;
          rowsOut.push({ c: m.c, pieces: m.pieces, item: key });
        } else {
          // bullets per second over the cycle ÷ shots to trigger × triggered per-use damage (A24's cap dropped)
          const per = hi(p.perHitPct); // fewer shots to trigger is optimistic
          const fs = p.falloff ? falloff : 1;
          if (!(per * fs > 0)) continue;
          const shots = Math.ceil(100 / (per * fs) - 1e-9);
          const m = profileLog(trig, 'perUse');
          if (!m) return null;
          rowsOut.push({ c: m.c + Math.log(pellets / shots), pieces: [...m.pieces, sustainedPiece], item: key });
        }
        continue;
      }
      if (p.kind !== 'on_hit_proc' || (p.trigger !== 'bullet' && p.trigger !== 'headshot')) continue;
      // the chance at its largest over [0, spHi]: every envelope below is non-decreasing in it
      const chance = p.procChancePct === null ? 100 : Math.max(0, hi(p.procChancePct));
      const cd = p.cooldown === null ? null : cdLo(p.cooldown);
      const hsrT = p.trigger === 'headshot' ? hsr : 1;
      let ch = chance / 100;
      let cdCap = true;
      if (p.rateModel === 'page_chain' && cd !== null && cd > 0 && chance > 0) ({ perBullet: ch, cdCap } = pageChainEnvelope(chance)); // M23
      const perBullet = hsrT * ch;
      /** M35 counts procs per magazine with the chance itself (no rate model). */
      const magPerBullet = (hsrT * chance) / 100;
      if (!(perBullet > 0)) continue;
      // rate (A11 / M23 envelope): min(hits per second × per-bullet chance, 1 / cooldown); log-min of concave pieces is concave
      // M23 (`pageChainRateCeil`): with w = log of the trigger's hits per second (concave), also rate ≤ 1/(cd + K e^(−w)),
      // K = 100/c − 1: −log(cd + K e^(−w)) is concave and non-decreasing in w, so concave in x
      const pageK = p.rateModel === 'page_chain' && cd !== null && cd > 0 && chance > 0 && chance <= 100 ? 100 / chance - 1 : null;
      const ratePiece: Piece = (x, grad) => {
        const n = x.length;
        const g1 = grad ? new Float64Array(n) : null;
        const w = hpsPiece(x, g1) + Math.log(hsrT);
        const a = w + Math.log(perBullet / hsrT);
        const b = cdCap && cd !== null && cd > 0 ? -Math.log(cd) : Infinity;
        let c = Infinity;
        let dc = 0;
        if (pageK !== null) {
          const e = pageK * Math.exp(-w);
          c = -Math.log(cd! + e);
          dc = e / (cd! + e);
        }
        if (a <= b && a <= c) { if (grad && g1) for (let k = 0; k < n; k++) grad[k]! += g1[k]!; return a; }
        if (c < b) { if (grad && g1) for (let k = 0; k < n; k++) grad[k]! += dc * g1[k]!; return c; }
        return b;
      };
      const magDivisor = p.magazineLimited === true
        ? ('AbilityCooldown' in it.props ? cdLo({ prop: 'AbilityCooldown' }) : chargeUp ? loOf(it, { prop: 'AbilityChargeUpTime' }, boons, spHi) : null)
        : null;
      /** M35: one magazine per use over the divisor: clip × pellets × chance × damage ÷ divisor. */
      const magPieces = (): { c: number; pieces: Piece[] } | null =>
        magDivisor !== null && magDivisor > 0 ? { c: Math.log((pellets * magPerBullet) / magDivisor), pieces: [(x, g) => vOf(x, g)] } : null;
      const timing = magPieces() ?? { c: 0, pieces: [ratePiece] };
      // main hit
      if (p.extraTargetsOnly !== true) {
        const type = p.damageType === 'melee' ? null : p.damageType;
        if (type === null) return null;
        const critBonus = p.critBonusPct ? Math.max(hi(p.critBonusPct), 0) / 100 : 0.65;
        const pct = p.amountPctOfHit ?? null;
        if (pct !== null && p.amountPctOf !== 'base_bullet') {
          // M22: % of the weapon hit after amps (base × weapon % × additive amps × multiplicative amps); the proc's own amps skipped
          const bulletAmps = mitigation('bullet', { additiveAmpsApply: true, falloff: false, canCrit: false, critBonus: 0.65 }, false);
          const own = mitigation(type, { ...p, critBonus }, true);
          const ampsOnly = bulletAmps.pieces.slice(0, 2); // additive pool and multiplicative amps (no falloff, crit or resist here)
          rowsOut.push({
            c: timing.c + own.c + (parried ? Math.log(1.25) : 0),
            pieces: [...timing.pieces, (x, g) => genLog(affine(pct), x, g) - Math.log(100), (x, g) => genLog(b0, x, g), (x, g) => genLog(wdGen, x, g), ...ampsOnly, ...own.pieces],
            item: key,
          });
        } else if (pct !== null) {
          // M22 base_bullet: % of hero base bullet damage (M3 baseBullet), with the proc's own amps
          const own = mitigation(type, { ...p, critBonus }, false);
          const baseBullet = w.bulletDamage + hero.perBoon.bulletDamage * problem.boons;
          rowsOut.push({ c: timing.c + own.c + Math.log(Math.max(baseBullet, 1e-300) / 100), pieces: [...timing.pieces, (x, g) => genLog(affine(pct), x, g), ...own.pieces], item: key });
        } else {
          const own = mitigation(type, { ...p, critBonus }, false);
          const amt = p.amount;
          if ('const' in amt && amt.const === 0) { /* a carrier with no damage of its own */ } else rowsOut.push({ c: timing.c + own.c, pieces: [...timing.pieces, (x, g) => genLog(affine(amt), x, g), ...own.pieces], item: key });
        }
      }
      // M26: nested rows ride on the same rate
      for (const id of p.onTrigger ?? []) {
        const n = rows.find((q) => q.id === id);
        if (!n || n.id === p.id || !active(n)) continue;
        const m = profileLog(n, 'perUse');
        if (!m) return null;
        rowsOut.push({ c: timing.c + m.c, pieces: [...timing.pieces, ...m.pieces], item: key });
      }
    }
  }
  return rowsOut;
}

/** M6 mirror (the engine's falloffScale): linear from startScale to endScale, constant beyond. */
function falloffScale(f: Dataset['heroes'][number]['weapon']['falloff'], distance: number): number {
  if (distance <= f.startRange) return f.startScale;
  if (distance >= f.endRange || f.endRange <= f.startRange) return f.endScale;
  const t = (distance - f.startRange) / (f.endRange - f.startRange);
  return f.startScale + (f.endScale - f.startScale) * t;
}

/** `lpRoom` that also returns a fractional choice reaching its value. */
function lpChoiceRoom(values: ReadonlyArray<Entry>, room: Room): { value: number; z: Map<string, number> } {
  const all = lpChoice(values, room.B, room.K);
  if (room.need <= 0) return all;
  const pos = values.filter((e) => e.v > 0).sort((p, q) => q.v / q.c - p.v / p.c);
  const split = splitMax(pos.filter((e) => room.green(e.key)), pos.filter((e) => !room.green(e.key)), room);
  if (all.value <= split.value) return all;
  // a fractional choice for the next tangent point (any point is valid): Dantzig on each side at the best split
  const g = lpChoice(pos.filter((e) => room.green(e.key)), split.bg, room.K);
  const n = lpChoice(pos.filter((e) => !room.green(e.key)), room.B - split.bg, room.K - room.need);
  return { value: split.value, z: new Map([...g.z, ...n.z]) };
}

/** LP relaxation (as `lpKnapsack`) that also returns the fractional choice of the smaller of its two relaxations. */
function lpChoice(values: ReadonlyArray<Entry>, budget: number, slots: number): { value: number; z: Map<string, number> } {
  const pos = values.filter((e) => e.v > 0);
  const za = new Map<string, number>();
  let a = 0;
  if (budget > 0 && slots > 0) {
    let left = budget;
    for (const e of [...pos].sort((p, q) => q.v / q.c - p.v / p.c)) {
      if (e.c <= left) { a += e.v; left -= e.c; za.set(e.key, 1); } else { const f = left / e.c; a += e.v * f; za.set(e.key, f); break; }
    }
  }
  const zb = new Map<string, number>();
  let b = 0;
  if (budget > 0 && slots > 0) for (const e of [...pos].sort((p, q) => q.v - p.v).slice(0, slots)) { b += e.v; zb.set(e.key, 1); }
  return a <= b ? { value: a, z: za } : { value: b, z: zb };
}

const FW_STEPS = 8;

/**
 * M40.10: Σ over the rows of exp(tangent bound). A row of an item in R counts only with that item bought: its bound adds the
 * item's own ingredients and solves the knapsack for the rest with the item's cost and slot taken.
 */
export function tangentBound(prep: BoundPrep, rows: LogRow[], P: string[], R: string[], B: number, K: number, ceil?: Float64Array): number {
  const n = prep.ingredients.length;
  const xP = new Float64Array(n);
  for (const [i, v] of prep.abilityVec) xP[i]! += v; // M56
  for (const k of P) for (const [i, v] of prep.vec.get(k) ?? []) xP[i]! += v;
  const Pset = new Set(P);
  const room0 = roomFor(prep, P, R, B, K);
  if (!roomFeasible(room0)) return 0;
  const rowBound = (row: LogRow, base: Float64Array, cand: string[], room: Room): { bound: number; tan: Tangent | null } => {
    let x0 = Float64Array.from(base);
    // A tangent needs a point where ℓ is finite. ℓ(base) = −∞ happens when something only a completion can add is missing
    // (shred against a 100% resist): then the tangent is taken at the node ceiling instead. ℓ is non-decreasing in every
    // ingredient and `ceil` ≥ x(C) for every completion C, so ℓ(ceil) = −∞ means the row is 0 in every completion.
    // No finite point and no ceiling: no information, +∞ (never 0).
    const lb = evalRow(row, x0, null);
    if (!(lb > -Infinity)) {
      if (ceil === undefined || Number.isNaN(lb)) return { bound: Infinity, tan: null };
      const lc = evalRow(row, ceil, null);
      if (lc === -Infinity) return { bound: 0, tan: null };
      if (!(lc > -Infinity)) return { bound: Infinity, tan: null };
      x0 = Float64Array.from(ceil);
    }
    let best = Infinity;
    let tan: Tangent | null = null;
    for (let step = 0; step < FW_STEPS; step++) {
      const g = new Float64Array(n);
      const l0 = evalRow(row, x0, g);
      if (!(l0 > -Infinity)) break; // a later Frank-Wolfe point with ℓ = −∞ (or NaN) gives no tangent: keep the best so far
      let lin0 = l0;
      for (let k = 0; k < n; k++) lin0 += g[k]! * (base[k]! - x0[k]!);
      const entries: Entry[] = [];
      for (const key of cand) {
        let v = 0;
        for (const [i, a] of prep.vec.get(key) ?? []) v += g[i]! * a;
        if (v > 0) entries.push({ key, v, c: prep.costOf.get(key)! });
      }
      const lp = lpChoiceRoom(entries, room);
      // the LP picks the next point; the exact knapsack (≤ the LP) gives this tangent's bound
      const u = lin0 + Math.min(lp.value, dpRoom(entries, room));
      if (u < best) {
        best = u; // NaN never replaces a bound
        tan = { lo: lin0, hi: u, v: new Map(entries.map((e) => [e.key, e.v] as const)) };
      }
      // next tangent point (Frank-Wolfe with step 2/(k + 2)): move towards the relaxed optimum of this linearisation; the
      // averaged step avoids the zig-zag between two vertices that a full step falls into. Any point is valid (M40.10).
      const gamma = 2 / (step + 2);
      const nx = Float64Array.from(base);
      for (const [key, z] of lp.z) for (const [i, a] of prep.vec.get(key) ?? []) nx[i]! += z * a;
      for (let k = 0; k < n; k++) x0[k] = x0[k]! + gamma * (nx[k]! - x0[k]!);
    }
    return { bound: Math.exp(best), tan };
  };
  let total = 0;
  /** M40.10 joint relaxation: the constant part and per-item weights of Σ_rows (linear upper bound of each row). */
  let jointConst = 0;
  const jointW = new Map<string, number>();
  let jointOk = true;
  const addW = (key: string, w: number): void => { if (w !== 0) jointW.set(key, (jointW.get(key) ?? 0) + w); };
  /** exp on [lo, hi] lies below its chord: e^t ≤ e^lo + β (t − lo), β = (e^hi − e^lo)/(hi − lo). */
  const chord = (t: Tangent): number => (t.hi > t.lo ? (Math.exp(t.hi) - Math.exp(t.lo)) / (t.hi - t.lo) : 0);
  const fixedRow = (r: LogRow): void => {
    const { bound, tan } = rowBound(r, xP, R, room0);
    total += bound;
    if (bound === 0) return; // the row is 0 in every completion
    if (tan === null || !Number.isFinite(bound)) { jointOk = false; return; }
    const beta = chord(tan);
    jointConst += Math.exp(tan.lo);
    for (const [k, v] of tan.v) addW(k, beta * v);
  };
  const itemRows = new Map<string, LogRow[]>();
  for (const r of rows) {
    if (r.item === null) { fixedRow(r); continue; }
    if (!Pset.has(r.item) && !R.includes(r.item)) continue;
    const list = itemRows.get(r.item) ?? [];
    list.push(r);
    itemRows.set(r.item, list);
  }
  const entries: Entry[] = [];
  for (const [key, list] of itemRows) {
    if (Pset.has(key)) {
      for (const r of list) fixedRow(r);
      continue;
    }
    const c = prep.costOf.get(key)!;
    const rest = R.filter((k) => k !== key);
    const after = roomAfter(prep, room0, key, rest);
    if (!roomFeasible(after)) continue; // no feasible completion owns this item
    const xi = Float64Array.from(xP);
    for (const [i, a] of prep.vec.get(key) ?? []) xi[i]! += a;
    let v = 0;
    for (const r of list) {
      const { bound, tan } = rowBound(r, xi, rest, after);
      v += bound;
      if (bound === 0) continue;
      if (tan === null || !Number.isFinite(bound)) { jointOk = false; continue; }
      // the row exists only when `key` is bought: z_key·e^t ≤ e^lo·z_key + β Σ_{i ≠ key} vᵢzᵢ (at z_key = 0 the right side is
      // ≥ 0; at z_key = 1, t − lo = Σ_{i ≠ key} vᵢzᵢ ∈ [0, hi − lo] and the chord applies)
      const beta = chord(tan);
      addW(key, Math.exp(tan.lo));
      for (const [k, w] of tan.v) if (k !== key) addW(k, beta * w);
    }
    entries.push({ key, v, c });
  }
  // which of R's row items are bought: a knapsack over their (already completion-maximised) row bounds
  const separate = total + knap(entries, room0);
  if (!jointOk) return separate;
  // M40.10 joint: one knapsack over the sum of every row's linear upper bound, so the rows share the souls and slots
  const joint = jointConst + knap([...jointW].filter(([, w]) => w > 0).map(([key, w]) => ({ key, v: w, c: prep.costOf.get(key)! })), room0);
  return Math.min(separate, joint);
}

/** The best tangent of one row (M40.10): t(z) ≤ t⁺(z) = lo + Σ vᵢzᵢ over the candidates with vᵢ > 0, and t⁺(z) ∈ [lo, hi] for every feasible z. */
interface Tangent { lo: number; hi: number; v: Map<string, number> }
