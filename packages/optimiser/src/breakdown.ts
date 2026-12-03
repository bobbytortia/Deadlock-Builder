import { computeBuild, isBulletTriggered } from '@dbm/engine';
import type { Dataset, StageId } from '@dbm/schema';
import type { BuyStage } from './buyOrder.ts';
import { describeItem, fmtNum } from './describe.ts';
import { bestTiers, toInput } from './feasible.ts';
import { deepComponents } from './problem.ts';
import type { Problem, Scored } from './types.ts';

export interface AbilityEffect {
  slot: 1 | 2 | 3 | 4;
  name: string;
  /** Change in the ability's damage per use, with versus without the item (percent), or null when there is no base to compare. */
  perUseDeltaPct: number | null;
  /** Change in the ability's sustained damage per second (percent), or null when there is no base to compare. */
  perSecondDeltaPct: number | null;
  /** True when the ability dealt no damage per use without the item and does with it (the percentages are then null). */
  newDamage: boolean;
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

/** Ability changes of this many percent or less (per use, per second and cooldown) are not listed (spec 6.5). */
export const ABILITY_DELTA_MIN_PCT = 1;

const CATEGORY = {
  weapon: { text: (a: string, b: string) => `+${a}% → +${b}% weapon damage` },
  spirit: { text: (a: string, b: string) => `+${a} → +${b} spirit power` },
  vitality: { text: (a: string, b: string) => `+${a}% → +${b}% max health` },
} as const;

type Row = { name: string; perUse: number | null; perSecond: number | null; cooldown: number | null };

/**
 * Spec 6.5: for each item of the final build, the stage it is bought in, what it does, what it adds (leave-one-out with tiers
 * re-optimised on both sides), how it changes each ability, and the M11 investment steps its purchase crosses in the buy order.
 */
export function breakdown(dataset: Dataset, problem: Problem, final: Scored, order: BuyStage[]): ItemBreakdown[] {
  const itemByKey = new Map(dataset.items.map((i) => [i.key, i] as const));
  const deep = deepComponents(itemByKey);
  const withRows = abilityRows(dataset, computeBuild(dataset, toInput(problem, final.items, final.abilities)));
  // both sides of `added` use exhaustive tiers, so greedy and exhaustive values never mix
  const withAlt = bestTiers(dataset, problem, final.items, 'exhaustive');

  return final.items.map((key) => {
    const item = itemByKey.get(key);
    if (!item) throw new Error(`unknown item ${key}`);
    const without = final.items.filter((k) => k !== key);
    // spec 6.5: added = measure(build) - measure(build without the item), tiers re-optimised
    const alt = bestTiers(dataset, problem, without, 'exhaustive');
    const value = withAlt.value - alt.value;
    const pct = alt.value !== 0 ? (value / Math.abs(alt.value)) * 100 : 0;

    // ability effects: same tiers with and without the item, so only the item's effect shows
    const woRows = abilityRows(dataset, computeBuild(dataset, toInput(problem, without, final.abilities)));
    const abilities: AbilityEffect[] = [];
    for (const slot of [1, 2, 3, 4] as const) {
      const a = withRows.get(slot);
      if (!a) continue;
      const b: Row = woRows.get(slot) ?? { name: a.name, perUse: null, perSecond: null, cooldown: null };
      const bUse = b.perUse ?? 0;
      const bSec = b.perSecond ?? 0;
      const newDamage = bUse === 0 && (a.perUse ?? 0) > 0;
      const perUseDeltaPct = !newDamage && a.perUse !== null && bUse !== 0 ? ((a.perUse - bUse) / Math.abs(bUse)) * 100 : null;
      const perSecondDeltaPct = !newDamage && a.perSecond !== null && bSec !== 0 ? ((a.perSecond - bSec) / Math.abs(bSec)) * 100 : null;
      const cooldownDeltaS = a.cooldown !== null && b.cooldown !== null ? a.cooldown - b.cooldown : null;
      const cdPct = a.cooldown !== null && b.cooldown !== null && b.cooldown !== 0 ? (Math.abs(a.cooldown - b.cooldown) / b.cooldown) * 100 : 0;
      if (
        newDamage ||
        Math.abs(perUseDeltaPct ?? 0) > ABILITY_DELTA_MIN_PCT ||
        Math.abs(perSecondDeltaPct ?? 0) > ABILITY_DELTA_MIN_PCT ||
        cdPct > ABILITY_DELTA_MIN_PCT
      )
        abilities.push({ slot, name: dataset.abilities.find((x) => x.key === a.name)?.name ?? a.name, perUseDeltaPct, perSecondDeltaPct, newDamage, cooldownDeltaS });
    }

    return { key, stage: stageOf(key, order), describes: describeItem(item, dataset.globalConditions), added: { value, pct }, abilities, thresholds: thresholds(dataset, key, order, deep) };
  });
}

function stageOf(key: string, order: BuyStage[]): StageId {
  const hit = order.find((s) => s.items.includes(key)) ?? order[order.length - 1];
  if (!hit) throw new Error('empty buy order');
  return hit.stage;
}

/** Per ability slot: damage per use and per second (sustained, over the cooldown cycle) summed over its rows, and its own cooldown (the shortest across its rows). */
export function abilityRows(dataset: Dataset, report: ReturnType<typeof computeBuild>): Map<1 | 2 | 3 | 4, Row> {
  const out = new Map<1 | 2 | 3 | 4, Row>();
  // M58: an ability's bullet-triggered rows (rates while firing, one hit per use) and the rows they fire are no casts: left out
  const notCasts = new Set<string>();
  for (const a of dataset.abilities) {
    for (const p of a.damage) {
      if (!isBulletTriggered(p)) continue;
      notCasts.add(`${a.key}.${p.id}`);
      if (p.kind === 'build_up') notCasts.add(`${a.key}.${p.onTrigger}`);
      else if (p.kind === 'on_hit_proc') for (const id of p.onTrigger ?? []) notCasts.add(`${a.key}.${id}`);
    }
  }
  for (const s of report.sources) {
    if (s.origin.kind !== 'ability' || notCasts.has(s.id)) continue;
    const prev = out.get(s.origin.slot) ?? { name: s.origin.key, perUse: null, perSecond: null, cooldown: null };
    if (s.perUse !== null) prev.perUse = (prev.perUse ?? 0) + s.perUse;
    const ps = s.sustainedPerSecond ?? s.perSecond;
    if (ps !== null) prev.perSecond = (prev.perSecond ?? 0) + ps;
    if (s.cooldownSeconds !== null) prev.cooldown = prev.cooldown === null ? s.cooldownSeconds : Math.min(prev.cooldown, s.cooldownSeconds);
    out.set(s.origin.slot, prev);
  }
  return out;
}

/**
 * M11 steps of the item's category crossed when it is bought. Replays the real purchase log (each stage's `bought`, in order):
 * spend is the listed cost of owned items in the category; an upgrade consumes its owned components.
 */
function thresholds(dataset: Dataset, key: string, order: BuyStage[], deep: (k: string) => string[]): string[] {
  const byKey = new Map(dataset.items.map((i) => [i.key, i] as const));
  const item = byKey.get(key);
  if (!item) return [];
  const spend = (owned: string[]): number => owned.reduce((a, k) => (byKey.get(k)?.slot === item.slot ? a + (byKey.get(k)?.cost ?? 0) : a), 0);
  let owned: string[] = [];
  for (const st of order) {
    for (const y of st.bought) {
      const gone = deep(y);
      const next = [...owned.filter((o) => !gone.includes(o)), y];
      if (y === key) {
        const before = spend(owned);
        const after = spend(next);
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
      owned = next;
    }
  }
  return [];
}
