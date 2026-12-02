import { STAGES } from '@dbm/builds';
import type { BuildInput, Dataset, StageId } from '@dbm/schema';
import { bestTiers } from './feasible.ts';
import { buildProblem, deepComponents } from './problem.ts';
import type { Infeasible, Problem, Scored } from './types.ts';

/** One purchase: `price` is the net souls paid (the item's cost minus the owned components it consumes, listed in `replaces`). */
export interface Purchase {
  key: string;
  price: number;
  replaces: string[];
}

export interface BuyStage {
  stage: StageId;
  /** The stage's souls, capped at the request's souls. */
  souls: number;
  /** Everything owned at the end of the stage, in purchase order (an upgrade sits where it was bought and replaces its components). */
  items: string[];
  /** The purchases made in this stage, in order (a component, then its upgrade, appear as two entries). Empty for a stage that repeats the previous one. */
  bought: string[];
  /** Parallel to `bought` (same order and length): each purchase's net price and the owned components it replaces. Empty for a repeated stage. */
  purchases: Purchase[];
  abilities: BuildInput['abilities'];
  value: number;
  /** Green (vitality) items held at the end of the stage, components included. */
  greens: number;
  /** Only the stage that reaches the request's souls: false if the items are not the final build (a bug; this throws outside production). */
  complete: boolean;
}

const EPS = 1e-9;

// Vite replaces `import.meta.env.PROD` at build time (a `globalThis.process` read would not be replaced, and `process` is
// undefined in a web worker). In plain Node there is no `import.meta.env`, so PROD is false and the invariant throws.
const PROD = (import.meta as { env?: { PROD?: boolean } }).env?.PROD === true;
const inProduction = (): boolean => PROD;

/**
 * Spec 6.3: a buy sequence for the final build, stage by stage (Lane, Early, Mid, Late, Full), capped at the request's souls.
 * Each stage uses its own slots, boons and ability points. Purchases carry over between stages. Greedy by measure gain per soul
 * (greedy ability tiers), where buying a component also scores the upgrade it leads to (one-step lookahead), and an upgrade
 * costs its price minus the owned components' costs (Items page). Moves are limited to the final build's items and their
 * components. A stage buys while something is affordable and does not lower the measure; the stage that reaches the request's
 * souls buys the whole final build.
 *
 * Green minimum (controller ruling): stage quota = minGreen > 0 ? ceil(minGreen x stageSouls / finalSouls) : 0, capped at the
 * greens in the final build. Each stage first buys greens (final-build greens or their components, best gain per soul first)
 * until it holds the quota, then continues greedily. Returns an infeasible result when a stage's problem cannot be built.
 *
 * `purchases` lists each buy with its net price (cost minus the consumed components' costs) and the components it replaces;
 * nothing is ever sold, so the prices summed up to a stage equal the cost of that stage's items.
 */
export function buyOrder(dataset: Dataset, problem: Problem, final: Scored): BuyStage[] | Infeasible {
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
  const isGreen = (k: string): boolean => itemByKey.get(k)?.slot === 'vitality';
  const finalSet = new Set(final.items);
  const moveSet = new Set<string>(final.items);
  for (const k of final.items) for (const d of deepOf(k)) moveSet.add(d);
  const finalGreens = final.items.filter(isGreen).length;

  const stageProblems = new Map<number, Problem>();
  const stageProblem = (souls: number): Problem | Infeasible => {
    let p = stageProblems.get(souls);
    if (!p) {
      const built = buildProblem(dataset, { ...req, souls, locks: [], excludes: [], minGreen: 0, minEhp: undefined });
      if ('status' in built) return built;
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
      out.push({ ...done, stage: st.id, items: [...done.items], bought: [], purchases: [], abilities: [...done.abilities] as BuildInput['abilities'] });
      continue;
    }
    const sp = stageProblem(souls);
    if ('status' in sp) return sp;
    const forced: boolean = souls >= req.souls;
    const quota = req.minGreen > 0 && req.souls > 0 ? Math.min(Math.ceil((req.minGreen * souls) / req.souls), finalGreens) : 0;
    const cache = new Map<string, number>();
    const val = (items: string[]): number => {
      const key = [...items].sort().join('|');
      let v = cache.get(key);
      if (v === undefined) cache.set(key, (v = bestTiers(dataset, sp, items, 'greedy').value));
      return v;
    };
    /** Owned after buying `y` (its owned components consumed), or null when the slots, budget or completion rule forbid it. */
    const buy = (have: string[], y: string): { next: string[]; price: number; gone: string[] } | null => {
      const gone = have.filter((o) => deepOf(y).has(o));
      const price = cost(y) - gone.reduce((a, o) => a + cost(o), 0);
      const next = [...have.filter((o) => !gone.includes(o)), y];
      const spent = have.reduce((a, o) => a + cost(o), 0);
      if (spent + price > souls || next.length > sp.slots) return null;
      if (next.length + pending(next) > problem.slots) return null;
      return { next, price, gone };
    };
    const bought: string[] = [];
    const purchases: Purchase[] = [];
    /** One greedy purchase (greens only while `greensOnly`); false when nothing qualifies. */
    const step = (greensOnly: boolean): boolean => {
      const cur = val(owned);
      let best: { y: string; next: string[]; score: number; price: number; gone: string[] } | null = null;
      for (const y of moveSet) {
        if (greensOnly && !isGreen(y)) continue;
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
        if (!forced && !greensOnly && score < -EPS) continue;
        if (best === null || score > best.score + EPS || (Math.abs(score - best.score) <= EPS && b.price < best.price)) best = { y, next: b.next, score, price: b.price, gone: b.gone };
      }
      if (best === null) return false;
      owned = best.next;
      bought.push(best.y);
      purchases.push({ key: best.y, price: best.price, replaces: best.gone });
      return true;
    };
    const greensHeld = (): number => owned.filter(isGreen).length;
    while (greensHeld() < quota && step(true));
    while (step(false));
    const complete = owned.length === final.items.length && owned.every((o) => finalSet.has(o));
    if (forced && !complete && !inProduction()) throw new Error(`buyOrder: the stage at ${souls} souls did not reach the final build`);
    const atFinal = forced && complete;
    const tiers: { abilities: BuildInput['abilities']; value: number } = atFinal ? { abilities: final.abilities, value: final.value } : bestTiers(dataset, sp, owned, 'exhaustive');
    done = { stage: st.id, souls, items: [...owned], bought, purchases, abilities: tiers.abilities, value: tiers.value, greens: greensHeld(), complete: forced ? complete : false };
    out.push(done);
  }
  return out;
}
