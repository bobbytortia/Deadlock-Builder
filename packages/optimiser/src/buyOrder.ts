import { STAGES } from '@dbm/builds';
import type { BuildInput, Dataset, StageId } from '@dbm/schema';
import { bestTiers } from './feasible.ts';
import { buildProblem, deepComponents } from './problem.ts';
import type { Problem, Scored } from './types.ts';

export interface BuyStage {
  stage: StageId;
  /** The stage's souls, capped at the request's souls. */
  souls: number;
  /** Everything owned at the end of the stage, in purchase order (an upgrade sits where it was bought and replaces its components). */
  items: string[];
  abilities: BuildInput['abilities'];
  value: number;
}

const EPS = 1e-9;

/**
 * Spec 6.3: a buy sequence for the final build, stage by stage (Lane, Early, Mid, Late, Full), capped at the request's souls.
 * Each stage uses its own slots, boons and ability points. Purchases carry over between stages. Greedy by measure gain per soul
 * (greedy ability tiers), where buying a component also scores the upgrade it leads to (one-step lookahead), and an upgrade
 * costs its price minus the owned components' costs (Items page). Moves are limited to the final build's items and their
 * components. A stage buys while something is affordable and does not lower the measure; the stage that reaches the request's
 * souls buys the whole final build.
 */
export function buyOrder(dataset: Dataset, problem: Problem, final: Scored): BuyStage[] {
  const req = problem.req;
  const itemByKey = new Map(dataset.items.map((i) => [i.key, i] as const));
  const deep = deepComponents(itemByKey);
  const deepSet = new Map<string, Set<string>>();
  const deepOf = (k: string): Set<string> => {
    let s = deepSet.get(k);
    if (!s) deepSet.set(k, (s = new Set(deep(k))));
    return s;
  };
  const cost = (k: string): number => itemByKey.get(k)?.cost ?? 0;
  const finalSet = new Set(final.items);
  const moveSet = new Set<string>(final.items);
  for (const k of final.items) for (const d of deepOf(k)) moveSet.add(d);

  const stageProblems = new Map<number, Problem>();
  const stageProblem = (souls: number): Problem => {
    let p = stageProblems.get(souls);
    if (!p) {
      const built = buildProblem(dataset, { ...req, souls, locks: [], excludes: [], minGreen: 0, minEhp: undefined });
      if ('status' in built) throw new Error(built.reason);
      stageProblems.set(souls, (p = built));
    }
    return p;
  };

  /** Final-build items still to buy that have no owned component (each needs a fresh slot). */
  const pending = (owned: string[]): number => {
    let n = 0;
    for (const x of final.items) if (!owned.includes(x) && !owned.some((o) => deepOf(x).has(o))) n++;
    return n;
  };

  const out: BuyStage[] = [];
  let owned: string[] = [];
  let done: BuyStage | null = null;
  for (const st of STAGES) {
    const souls = Math.min(st.souls, req.souls);
    if (done && done.souls === souls) {
      out.push({ ...done, stage: st.id, items: [...done.items], abilities: [...done.abilities] as BuildInput['abilities'] });
      continue;
    }
    const sp = stageProblem(souls);
    const forced: boolean = souls >= req.souls;
    const cache = new Map<string, number>();
    const val = (items: string[]): number => {
      const key = [...items].sort().join('|');
      let v = cache.get(key);
      if (v === undefined) cache.set(key, (v = bestTiers(dataset, sp, items, 'greedy').value));
      return v;
    };
    /** Owned after buying `y` (its owned components consumed), or null when the slots, budget or completion rule forbid it. */
    const buy = (have: string[], y: string): { next: string[]; price: number } | null => {
      const gone = have.filter((o) => deepOf(y).has(o));
      const price = cost(y) - gone.reduce((a, o) => a + cost(o), 0);
      const next = [...have.filter((o) => !gone.includes(o)), y];
      const spent = have.reduce((a, o) => a + cost(o), 0);
      if (spent + price > souls || next.length > sp.slots) return null;
      if (next.length + pending(next) > problem.slots) return null;
      return { next, price };
    };
    for (;;) {
      const cur = val(owned);
      let best: { next: string[]; score: number; price: number } | null = null;
      for (const y of moveSet) {
        if (owned.includes(y) || owned.some((o) => deepOf(o).has(y))) continue;
        const b = buy(owned, y);
        if (!b) continue;
        let score = (val(b.next) - cur) / Math.max(b.price, 1);
        // one-step lookahead: a component also scores the upgrade it leads to
        for (const x of finalSet) {
          if (x === y || b.next.includes(x) || !deepOf(x).has(y)) continue;
          const b2 = buy(b.next, x);
          if (!b2) continue;
          score = Math.max(score, (val(b2.next) - cur) / Math.max(b.price + b2.price, 1));
        }
        if (!forced && score < -EPS) continue;
        if (best === null || score > best.score + EPS || (Math.abs(score - best.score) <= EPS && b.price < best.price)) best = { next: b.next, score, price: b.price };
      }
      if (best === null) break;
      owned = best.next;
    }
    const atFinal: boolean = forced && owned.length === final.items.length && owned.every((o) => finalSet.has(o));
    const tiers: { abilities: BuildInput['abilities']; value: number } = atFinal ? { abilities: final.abilities, value: final.value } : bestTiers(dataset, sp, owned, 'exhaustive');
    done = { stage: st.id, souls, items: [...owned], abilities: tiers.abilities, value: tiers.value };
    out.push(done);
  }
  return out;
}
