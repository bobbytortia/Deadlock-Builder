import { computeBuild } from '@dbm/engine';
import type { Dataset, StageId } from '@dbm/schema';
import type { BuyStage } from './buyOrder.ts';
import { describeItem, fmtNum } from './describe.ts';
import { bestTiers, toInput } from './feasible.ts';
import { deepComponents } from './problem.ts';
import type { Problem, Scored } from './types.ts';

export interface AbilityEffect {
  slot: 1 | 2 | 3 | 4;
  name: string;
  /** Change in the ability's damage per use, with versus without the item (percent), or null when it has none either way. */
  perUseDeltaPct: number | null;
  /** Change in the ability's cooldown in seconds (negative is shorter), or null when it has none. */
  cooldownDeltaS: number | null;
}

export interface ItemBreakdown {
  key: string;
  stage: StageId;
  describes: string[];
  /** Leave-one-out: the build's measure minus the measure without the item (ability tiers re-optimised). */
  added: { value: number; pct: number };
  abilities: AbilityEffect[];
  thresholds: string[];
}

/** Ability changes below this many percent are not listed (spec 6.5). */
export const ABILITY_DELTA_MIN_PCT = 1;

const CATEGORY = {
  weapon: { text: (a: string, b: string) => `+${a}% → +${b}% weapon damage` },
  spirit: { text: (a: string, b: string) => `+${a} → +${b} spirit power` },
  vitality: { text: (a: string, b: string) => `+${a}% → +${b}% max health` },
} as const;

/**
 * Spec 6.5: for each item of the final build, the stage it is bought in, what it does, what it adds (leave-one-out with tiers
 * re-optimised), how it changes each ability, and the M11 investment steps its purchase crosses in the buy order.
 */
export function breakdown(dataset: Dataset, problem: Problem, final: Scored, order: BuyStage[]): ItemBreakdown[] {
  const itemByKey = new Map(dataset.items.map((i) => [i.key, i] as const));
  const deep = deepComponents(itemByKey);
  const withInput = toInput(problem, final.items, final.abilities);
  const withReport = computeBuild(dataset, withInput);
  const rows = (report: ReturnType<typeof computeBuild>) => abilityRows(report);
  const withRows = rows(withReport);

  return final.items.map((key) => {
    const item = itemByKey.get(key);
    if (!item) throw new Error(`unknown item ${key}`);
    const without = final.items.filter((k) => k !== key);
    // M-free arithmetic on measures: added = measure(build) − measure(build without the item), tiers re-optimised
    const alt = bestTiers(dataset, problem, without, 'exhaustive');
    const value = final.value - alt.value;
    const pct = alt.value !== 0 ? (value / Math.abs(alt.value)) * 100 : 0;

    // ability effects: same tiers with and without the item, so only the item's effect shows
    const woRows = rows(computeBuild(dataset, toInput(problem, without, final.abilities)));
    const abilities: AbilityEffect[] = [];
    for (const slot of [1, 2, 3, 4] as const) {
      const a = withRows.get(slot);
      const b = woRows.get(slot);
      if (!a || !b) continue;
      const perUseDeltaPct = a.perUse !== null && b.perUse !== null && b.perUse !== 0 ? ((a.perUse - b.perUse) / Math.abs(b.perUse)) * 100 : null;
      const cooldownDeltaS = a.cooldown !== null && b.cooldown !== null ? a.cooldown - b.cooldown : null;
      const cdPct = a.cooldown !== null && b.cooldown !== null && b.cooldown !== 0 ? (Math.abs(a.cooldown - b.cooldown) / b.cooldown) * 100 : 0;
      if (Math.abs(perUseDeltaPct ?? 0) > ABILITY_DELTA_MIN_PCT || cdPct > ABILITY_DELTA_MIN_PCT)
        abilities.push({ slot, name: dataset.abilities.find((x) => x.key === a.name)?.name ?? a.name, perUseDeltaPct, cooldownDeltaS });
    }

    return { key, stage: stageOf(key, order), describes: describeItem(item), added: { value, pct }, abilities, thresholds: thresholds(dataset, key, order, deep) };
  });
}

function stageOf(key: string, order: BuyStage[]): StageId {
  const hit = order.find((s) => s.items.includes(key)) ?? order[order.length - 1];
  if (!hit) throw new Error('empty buy order');
  return hit.stage;
}

function abilityRows(report: ReturnType<typeof computeBuild>): Map<1 | 2 | 3 | 4, { name: string; perUse: number | null; cooldown: number | null }> {
  const out = new Map<1 | 2 | 3 | 4, { name: string; perUse: number | null; cooldown: number | null }>();
  for (const s of report.sources) {
    if (s.origin.kind !== 'ability') continue;
    const prev = out.get(s.origin.slot) ?? { name: s.origin.key, perUse: null, cooldown: null };
    if (s.perUse !== null) prev.perUse = (prev.perUse ?? 0) + s.perUse;
    if (s.cooldownSeconds !== null && prev.cooldown === null) prev.cooldown = s.cooldownSeconds;
    out.set(s.origin.slot, prev);
  }
  return out;
}

/** M11 steps of the item's category crossed when it is bought: spend goes from the owned cost before it to the owned cost with it. */
function thresholds(dataset: Dataset, key: string, order: BuyStage[], deep: (k: string) => string[]): string[] {
  const item = dataset.items.find((i) => i.key === key);
  if (!item) return [];
  const idx = order.findIndex((s) => s.items.includes(key));
  const stage = order[idx < 0 ? order.length - 1 : idx];
  if (!stage) return [];
  const prevItems = idx > 0 ? (order[idx - 1]?.items ?? []) : [];
  const cost = (k: string): number => dataset.items.find((i) => i.key === k)?.cost ?? 0;
  const inCat = (k: string): boolean => dataset.items.find((i) => i.key === k)?.slot === item.slot;
  const pos = stage.items.indexOf(key);
  const preceding = stage.items.slice(0, Math.max(pos, 0)).filter(inCat).reduce((a, k) => a + cost(k), 0);
  const comps = deep(key).filter((c) => prevItems.includes(c) && inCat(c)).reduce((a, c) => a + cost(c), 0);
  const before = preceding + comps; // spend just before the purchase
  const after = preceding + item.cost; // spend with it (its components are consumed)
  const steps = dataset.investment[item.slot];
  const out: string[] = [];
  for (const s of steps) {
    if (s.threshold > before && s.threshold <= after) {
      const prev = steps.reduce((b, t) => (t.threshold < s.threshold ? t.bonus : b), 0);
      out.push(`${s.threshold.toLocaleString('en-US')} ${item.slot} souls: ${CATEGORY[item.slot].text(fmtNum(prev), fmtNum(s.bonus))}`);
    }
  }
  return out;
}
