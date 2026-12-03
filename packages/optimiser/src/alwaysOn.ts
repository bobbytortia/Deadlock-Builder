import { levelAtSouls } from '@dbm/builds';
import { applyUpgradeDelta, averageRampStacks } from '@dbm/engine';
import type { ConditionDef, Dataset, ValueRef } from '@dbm/schema';
import type { OptimiseRequest } from './types.ts';

type Item = Dataset['items'][number];
type Ability = Dataset['abilities'][number];

/** Default window a ramp is averaged over for a non-fight measure with the option on (the fight window's default). */
export const RAMP_WINDOW_DEFAULT = 10;

/** Every condition in its off state: toggles off, stacks 0 (a stored ramp kept), context checks replaced by off toggles. */
function offDef(def: ConditionDef): ConditionDef {
  switch (def.kind) {
    case 'toggle':
      return { ...def, default: false };
    case 'stacks':
      return { ...def, default: 0 };
    case 'context':
      return { kind: 'toggle', id: def.id, label: def.label, default: false };
    default:
      return def;
  }
}

const views = new WeakMap<Dataset, Map<string, Dataset>>();

/**
 * The dataset with every condition off, memoised per source dataset and ramp averages so its identity is stable. `ramps`
 * gives a ramp's stack default (a non-fight measure's average; it may be fractional, as the fight's own M38 override is).
 */
function conditionsOff(dataset: Dataset, ramps: ReadonlyMap<string, number>): Dataset {
  const key = [...ramps].map(([id, n]) => `${id}=${n}`).join(',');
  let byKey = views.get(dataset);
  if (!byKey) views.set(dataset, (byKey = new Map()));
  const hit = byKey.get(key);
  if (hit) return hit;
  const off = (def: ConditionDef): ConditionDef => {
    const d = offDef(def);
    const n = ramps.get(d.id);
    return n !== undefined && d.kind === 'stacks' ? { ...d, default: n } : d;
  };
  const out: Dataset = {
    ...dataset,
    globalConditions: dataset.globalConditions.map(off),
    items: dataset.items.map((i) => ({ ...i, conditions: i.conditions.map(off) })),
    abilities: dataset.abilities.map((a) => ({ ...a, conditions: a.conditions.map(off) })),
  };
  byKey.set(key, out);
  return out;
}

/** A value at the given boons with no spirit power (power_increase scales only), as the optimiser reads condition caps. */
function atBoons(item: Item, ref: ValueRef, boons: number): number {
  if ('const' in ref) return ref.const;
  if ('product' in ref) return ref.product.reduce((a, f) => a * atBoons(item, f, boons), 1); // M50 (abilities only; never on an item)
  const p = item.props[ref.prop];
  if (!p) return NaN;
  let v = p.value.base;
  for (const sc of p.value.scales) if (sc.type === 'power_increase') v += sc.coef * boons;
  return v;
}

/** `atBoons` for an ability at tier `t` (A6: the upgrades of tiers 1..t applied, as the engine reads the prop). */
function atBoonsAt(a: Ability, ref: ValueRef, boons: number, t: number): number {
  if ('const' in ref) return ref.const;
  if ('product' in ref) return ref.product.reduce((acc, f) => acc * atBoonsAt(a, f, boons, t), 1);
  const p = a.props[ref.prop];
  let cur = { base: p?.value.base ?? 0, scales: (p?.value.scales ?? []).map((s) => ({ ...s })) };
  if (!p && !a.upgrades.some((u) => ref.prop in u.deltas)) return NaN;
  for (let i = 0; i < t && i < a.upgrades.length; i++) {
    const d = a.upgrades[i]!.deltas[ref.prop];
    if (d) cur = applyUpgradeDelta(cur, d);
  }
  let v = cur.base;
  for (const sc of cur.scales) if (sc.type === 'power_increase') v += sc.coef * boons;
  return v;
}

/**
 * The dataset and request a run scores under (docs/specs/always-on-only.md). Without `alwaysOnOnly` they are the inputs
 * themselves. With it: every condition is off (toggles off, stacks 0, distance and health checks false), the user's
 * conditions are dropped except ability-slot choices, and a stored ramp follows M38: the fight averages it from 0 over its
 * window (the id stays unset), and any other measure takes its average over `rampWindowSeconds` as the stack default. The bound and phase 2 read
 * conditions only from these, so a proof covers exactly what is scored.
 */
export function scoringView(dataset: Dataset, req: OptimiseRequest): { dataset: Dataset; req: OptimiseRequest } {
  if (!req.alwaysOnOnly) return { dataset, req };
  const slotIds = new Set(
    [...dataset.globalConditions, ...dataset.items.flatMap((i) => i.conditions), ...dataset.abilities.flatMap((a) => a.conditions)]
      .filter((d) => d.kind === 'ability_slot')
      .map((d) => d.id),
  );
  const conditions: Record<string, boolean | number> = {};
  for (const [id, v] of Object.entries(req.settings.conditions)) if (slotIds.has(id)) conditions[id] = v;
  // the conditions record takes whole stack counts only, so a non-fight measure's ramp average goes in the def's default
  const ramps = new Map<string, number>();
  if (req.measure.kind !== 'fight') {
    const window = req.rampWindowSeconds ?? RAMP_WINDOW_DEFAULT;
    const boons = levelAtSouls(dataset.levels, req.souls).boons;
    for (const item of dataset.items) {
      for (const def of item.conditions) {
        if (def.kind !== 'stacks' || def.ramp === undefined) continue;
        const r = def.ramp;
        const cap = Math.min(atBoons(item, r.cap, boons), atBoons(item, def.max, boons));
        const rate = r.perSecond !== undefined ? { perSecond: atBoons(item, r.perSecond, boons) } : { secondsToMax: atBoons(item, r.secondsToMax!, boons) };
        ramps.set(def.id, averageRampStacks(window, cap, rate));
      }
    }
    // M56: an ability's stored ramp the same way. Its cap and rate can change with the tier, which the stack default cannot, so
    // the average is taken at the tier where it is smallest (a count the build never falls below: nothing is over-counted)
    for (const a of dataset.abilities) {
      for (const def of a.conditions) {
        if (def.kind !== 'stacks' || def.ramp === undefined) continue;
        const r = def.ramp;
        let lowest = Infinity;
        for (let t = 0; t <= 3; t++) {
          const cap = Math.min(atBoonsAt(a, r.cap, boons, t), atBoonsAt(a, def.max, boons, t));
          const rate = r.perSecond !== undefined ? { perSecond: atBoonsAt(a, r.perSecond, boons, t) } : { secondsToMax: atBoonsAt(a, r.secondsToMax!, boons, t) };
          lowest = Math.min(lowest, averageRampStacks(window, cap, rate));
        }
        if (Number.isFinite(lowest)) ramps.set(def.id, lowest);
      }
    }
  }
  return { dataset: conditionsOff(dataset, ramps), req: { ...req, settings: { ...req.settings, conditions } } };
}
