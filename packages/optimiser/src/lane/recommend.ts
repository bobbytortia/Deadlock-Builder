import { computeBuild, laneTrader } from '@dbm/engine';
import type { BuildInput, BuildInputDraft, Dataset, LaneHero, LaneTradeResult } from '@dbm/schema';
import { buildProblem } from '../problem.ts';
import { nonDominatedTierSets, preferTiers } from '../tiers.ts';
import type { Candidate, Infeasible, Problem } from '../types.ts';
import { NO_CROSS } from './cross.ts';
import { laneLoadout } from './loadout.ts';
import { MELEE_HEAVY, heavyMeleePer10s } from './melee.ts';
import type { LaneHooks, LaneRequest, LaneResult, Loadout, RankedItem, Verdict } from './types.ts';
import { whyLine } from './why.ts';

type Abilities = BuildInput['abilities'];
interface Evaluated {
  abilities: Abilities;
  r: LaneTradeResult;
}

const bad = (reason: string): Infeasible => ({ status: 'infeasible', reason });

/** a ÷ b, with equal values (0 ÷ 0, ∞ ÷ ∞) giving exactly 1, so an unchanged side never reads as NaN. */
const rat = (a: number, b: number): number => (a === b ? 1 : a / b);

/**
 * Spec lane-mode §5.2: trade_with ÷ trade_without, as out_with ÷ out_without × in_without ÷ in_with. Equal to the plain ratio
 * when both trades are finite and non-zero; when the enemies deal you nothing either way (trade = ∞), the out part alone.
 */
const tradeRatio = (w: LaneTradeResult, wo: LaneTradeResult): number => rat(w.out, wo.out) * rat(wo.in, w.in);

/** Larger is a better trade; when in = 0 on both, the larger out. */
function better(a: LaneTradeResult, b: LaneTradeResult): number {
  if (a.in === 0 && b.in === 0) return a.out - b.out;
  if (a.trade === b.trade) return 0;
  return a.trade > b.trade ? 1 : -1;
}

const verdict = (r: LaneTradeResult): Verdict => ({ trade: r.trade, outPct: r.out * 100, inPct: r.in * 100 });

/** M8 bounds of `TargetInput` (as the engine's lane target). */
const clampResist = (x: number): number => Math.min(100, Math.max(-100, x));

/**
 * Spec lane-mode §6: rank every legal, affordable item by how much it alone improves the lane trade (M41), and fill a
 * suggested buy greedily by trade gain per soul, then one pass of single swaps.
 */
export function recommendLane(dataset: Dataset, req: LaneRequest, hooks: LaneHooks = {}): LaneResult | Infeasible {
  const T = req.windowSeconds;
  if (!Number.isFinite(T) || T < 3 || T > 30) return bad('The trade window must be from 3 to 30 seconds.');
  const others = [...(req.partnerKey === null ? [] : [req.partnerKey]), ...req.enemyKeys];
  for (const k of [req.heroKey, ...others]) if (!dataset.heroes.some((h) => h.key === k)) return bad(`Unknown hero: ${k}.`);

  const problem = buildProblem(dataset, {
    heroKey: req.heroKey,
    souls: req.souls,
    measure: { kind: 'fight', windowSeconds: T },
    minGreen: 0,
    locks: [],
    excludes: [],
    settings: req.settings,
    // defence and enemy-output debuffs matter here, so the fight measure's relevance pruning is skipped
    skipRelevance: true,
  });
  if ('status' in problem) return problem;
  const only = hooks.onlyCandidates === undefined ? null : new Set(hooks.onlyCandidates);
  const candidates: Candidate[] = hooks.excludeCandidates === true ? [] : problem.candidates.filter((c) => only === null || only.has(c.key));

  const meleeList = hooks.meleeHeavy ?? MELEE_HEAVY;
  const s = req.settings;
  // spec lane-mode §5.1: distance and headshot rate come from My build; conditions are the dataset defaults (A131)
  const withCombat = (l: Loadout): Loadout => ({ ...l, input: { ...l.input, combat: s.combat } });
  const loadouts = others.map((k) => withCombat(laneLoadout(dataset, k, req.builds[k] ?? null, req.souls)));
  const lh = (l: Loadout): LaneHero => ({ input: l.input, heavyMeleePer10s: heavyMeleePer10s(l.heroKey, meleeList) });
  const partner = req.partnerKey === null ? null : loadouts[0]!;
  const enemies = loadouts.slice(req.partnerKey === null ? 0 : 1);
  // R8: one stand-in item per (slot, cost) with no effects of its own: owning it buys only the slot investment (M11), so the
  // why line can tell an item's own effect from that generic gain
  const phantomKey = (c: Candidate): string => `lane_investment_${c.slot}_${c.cost}`;
  const phantoms = new Map<string, Dataset['items'][number]>();
  for (const c of candidates) {
    const key = phantomKey(c);
    if (phantoms.has(key)) continue;
    const like = dataset.items.find((i) => i.key === c.key)!;
    phantoms.set(key, { ...like, id: -1 - phantoms.size, key, name: `${c.slot} investment`, components: [], isImbue: false, props: {}, modifiers: [], damage: [], conditions: [] });
  }
  const tradeData: Dataset = phantoms.size === 0 ? dataset : { ...dataset, items: [...dataset.items, ...phantoms.values()] };
  const trader = laneTrader(tradeData, {
    partner: partner === null ? null : lh(partner),
    enemies: enemies.map(lh) as [LaneHero] | [LaneHero, LaneHero],
    windowSeconds: T,
    noCross: NO_CROSS,
  });
  const youHeavy = heavyMeleePer10s(req.heroKey, meleeList);
  const youInput = (items: string[], abilities: Abilities): BuildInputDraft => ({
    heroKey: req.heroKey,
    boons: problem.boons,
    abilities,
    items,
    conditions: s.conditions,
    combat: s.combat,
    target: s.target,
  });

  // spec lane-mode §6: for each evaluated item set, the tier set maximising the trade (exact ties: preferTiers).
  // ASSUMPTION(A132): the trade does not decrease when an ability is unlocked or upgraded, so only the tier sets no other valid
  // set dominates are searched (a dominated set can at best tie, and ties already go to more unlocks and points)
  const tierSets = hooks.exhaustiveTiers === true ? problem.tierSets : nonDominatedTierSets(problem.tierSets);
  const memo = new Map<string, Evaluated>();
  const evaluate = (items: string[]): Evaluated => {
    const key = [...items].sort().join(',');
    const hit = memo.get(key);
    if (hit) return hit;
    let best: Evaluated | null = null;
    for (const abilities of tierSets) {
      const r = trader({ input: youInput(items, abilities), heavyMeleePer10s: youHeavy });
      const d = best === null ? 1 : better(r, best.r);
      if (d > 0 || (d === 0 && preferTiers(problem.tierCosts, abilities, best!.abilities) < 0)) best = { abilities, r };
    }
    memo.set(key, best!);
    return best!;
  };

  const base = evaluate([]);
  const enemyKeys = [...req.enemyKeys];

  // ranked: each candidate alone on the empty build
  const ranked: RankedItem[] = candidates.map((c) => {
    const e = evaluate([c.key]);
    const generic = evaluate([phantomKey(c)]);
    const valuePct = (tradeRatio(e.r, base.r) - 1) * 100;
    return {
      key: c.key,
      valuePct,
      offencePct: (rat(e.r.out, base.r.out) - 1) * 100,
      defencePct: (rat(base.r.in, e.r.in) - 1) * 100,
      why: whyLine(dataset, c.key, { without: base.r, with: e.r, investmentOnly: generic.r, windowSeconds: T, enemyKeys, valuePct }),
    };
  });
  const costOf = (k: string): number => problem.byKey[k]!.cost;
  ranked.sort((a, b) => b.valuePct - a.valuePct || costOf(a.key) - costOf(b.key) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const suggested = suggestBuy(problem, candidates, evaluate, req.souls, hooks.skipBestSingleGuard !== true);

  // the suggested build against enemy 1 alone, for the normal calculator (enemy 1's resolved stats, as laneTrade's target)
  const e1 = enemies[0]!;
  const e1Stats = computeBuild(dataset, { ...e1.input, targetMods: [] }).stats;
  const e1Hero = dataset.heroes.find((h) => h.key === e1.heroKey)!;
  const youVsEnemy1: BuildInputDraft = {
    ...youInput(suggested.items, suggested.e.abilities),
    target: {
      maxHealth: e1Stats.maxHealth.value,
      currentHealthPct: s.target.currentHealthPct,
      bulletResistPct: clampResist(e1Stats.bullet_resist.value),
      spiritResistPct: clampResist(e1Stats.spirit_resist.value),
      meleeResistPct: clampResist(e1Stats.melee_resist.value),
      critReductionPct: clampResist(e1Hero.base.critDamageReceivedPct),
    },
  };

  return {
    status: 'ok',
    base: verdict(base.r),
    suggested: { items: suggested.items, abilities: suggested.e.abilities, verdict: verdict(suggested.e.r) },
    ranked,
    loadouts,
    meleeHeavy: [req.heroKey, ...others].filter((k) => k in meleeList),
    youVsEnemy1,
  };
}

/**
 * Spec lane-mode §6, suggested buy: repeatedly add the candidate with the largest trade gain per soul of its price difference
 * (an upgrade replaces its owned components and costs the difference) among those that fit the budget and slots, until the
 * best gain is ≤ 0; then one pass of single swaps (remove one, add one) taking the first strict improvement for each owned
 * item. Candidates are tried in the problem's order, so ties go to the earlier one. Ruling R9: greedy by gain per soul can let
 * cheap picks block an expensive best single item, so the result is then compared with the best single affordable item and
 * the higher trade is kept (a tie keeps the greedy set).
 */
function suggestBuy(problem: Problem, candidates: Candidate[], evaluate: (items: string[]) => Evaluated, souls: number, guard: boolean): { items: string[]; e: Evaluated } {
  const cost = (items: string[]): number => items.reduce((a, k) => a + problem.byKey[k]!.cost, 0);
  /** `items` with `c` added (its owned components replaced), or null when that is not a legal buy within budget and slots. */
  const add = (items: string[], c: Candidate): string[] | null => {
    if (items.includes(c.key)) return null;
    if (items.some((k) => problem.byKey[k]!.componentsDeep.includes(c.key))) return null; // a component of an owned item
    const next = [...items.filter((k) => !c.componentsDeep.includes(k)), c.key];
    if (next.length > problem.slots || cost(next) > souls) return null;
    return next;
  };

  let items: string[] = [];
  let cur = evaluate(items);
  for (;;) {
    let best: { items: string[]; e: Evaluated; score: number; gain: number } | null = null;
    const curCost = cost(items);
    for (const c of candidates) {
      const next = add(items, c);
      if (next === null) continue;
      const e = evaluate(next);
      const gain = tradeRatio(e.r, cur.r) - 1;
      // the price difference; an upgrade costs at least its components, the floor of 1 only guards bad data
      const score = gain / Math.max(1, cost(next) - curCost);
      if (best === null || score > best.score) best = { items: next, e, score, gain };
    }
    if (best === null || !(best.gain > 0)) break;
    items = best.items;
    cur = best.e;
  }

  // one pass of single swaps
  for (const owned of [...items]) {
    if (!items.includes(owned)) continue;
    const without = items.filter((k) => k !== owned);
    for (const c of candidates) {
      if (c.key === owned) continue;
      const next = add(without, c);
      if (next === null) continue;
      const e = evaluate(next);
      if (tradeRatio(e.r, cur.r) > 1) {
        items = next;
        cur = e;
        break;
      }
    }
  }
  // R9: never worse than the best single item (every candidate is affordable alone and one item always fits the slots)
  if (guard) {
    let single: { items: string[]; e: Evaluated } | null = null;
    for (const c of candidates) {
      const e = evaluate([c.key]);
      if (single === null || better(e.r, single.e.r) > 0) single = { items: [c.key], e };
    }
    if (single !== null && better(single.e.r, cur.r) > 0) return single;
  }
  return { items, e: cur };
}
