import { levelAtSouls } from '@dbm/builds';
import type { Dataset, StatKey } from '@dbm/schema';
import { DEFENSIVE_STATS, heroScalesWithWeapon, isItemRelevant, itemsHaveHitPctProcs, relevantStats } from './relevance.ts';
import type { RelevanceContext } from './relevance.ts';
import type { Candidate, Infeasible, OptimiseRequest, Problem } from './types.ts';

type Item = Dataset['items'][number];

/** Spec 6.6 item 5: 9 slots below 18,000 souls, 12 from 18,000 (the Mid stage). */
export const EXTRA_SLOTS_SOULS = 18000;

const bad = (reason: string): Infeasible => ({ status: 'infeasible', reason });

/** Transitive closure of an item's components (spec 3: no item with its own component). */
function deepComponents(byKey: ReadonlyMap<string, Item>): (key: string) => string[] {
  const cache = new Map<string, Set<string>>();
  const tree = (key: string): Set<string> => {
    const hit = cache.get(key);
    if (hit) return hit;
    const out = new Set<string>();
    cache.set(key, out); // guards against a cycle in bad data
    for (const c of byKey.get(key)?.components ?? []) {
      out.add(c);
      for (const d of tree(c)) out.add(d);
    }
    return out;
  };
  return (key) => [...tree(key)].sort();
}

/** Modifier fields that make an item's effect more than "plain stat value": such items are never compared for dominance. */
function plainStats(item: Item): Map<string, number> | null {
  if (item.damage.length > 0 || item.conditions.length > 0 || item.isImbue || item.modelStatus === 'unmodelled') return null;
  const out = new Map<string, number>();
  for (const m of item.modifiers) {
    if (m.condition !== null || m.appliesTo !== undefined || m.requires !== undefined || m.extraCast !== undefined) return null;
    if (m.resistIgnoreChance !== undefined || m.magazineLimited !== undefined || m.exceptUltimate !== undefined) return null;
    if (m.stat === 'spirit_damage_reduction') return null; // adds with itself, multiplies against others: not simply "more is better"
    let v: number;
    if ('const' in m.value) v = m.value.const;
    else {
      const p = item.props[m.value.prop];
      if (!p || p.value.scales.length > 0) return null;
      v = m.value.negate === true ? -p.value.base : p.value.base;
    }
    const k = `${m.stat}|${m.scope}|${m.target}`;
    out.set(k, (out.get(k) ?? 0) + v);
  }
  return out;
}

export function buildProblem(dataset: Dataset, req: OptimiseRequest): Problem | Infeasible {
  const hero = dataset.heroes.find((h) => h.key === req.heroKey);
  if (!hero) return bad(`Unknown hero: ${req.heroKey}.`);
  if (!Number.isInteger(req.minGreen) || req.minGreen < 0 || req.minGreen > 4) return bad('The green minimum must be a whole number from 0 to 4.');
  if (!(req.souls >= 0)) return bad('Souls must be zero or more.');

  // M10 / spec 6.6 item 5
  const level = levelAtSouls(dataset.levels, req.souls);
  const slots: 9 | 12 = req.souls >= EXTRA_SLOTS_SOULS ? 12 : 9;

  const itemByKey = new Map<string, Item>(dataset.items.map((i) => [i.key, i]));
  const deep = deepComponents(itemByKey);
  const toCandidate = (i: Item): Candidate => ({ key: i.key, slot: i.slot, cost: i.cost, tier: i.tier, componentsDeep: deep(i.key) });
  const excluded = new Set(req.excludes);

  // locks
  const locks: Item[] = [];
  for (const k of req.locks) {
    const it = itemByKey.get(k);
    if (!it) return bad(`Locked item is unknown: ${k}.`);
    if (excluded.has(k)) return bad(`${it.name} is both locked and excluded.`);
    if (it.modelStatus === 'unmodelled') return bad(`${it.name} is not modelled, so it cannot be locked.`);
    if (locks.some((l) => l.key === k)) return bad(`${it.name} is locked twice.`);
    locks.push(it);
  }
  if (locks.length > slots) return bad(`${locks.length} locked items need more than the ${slots} slots available at ${req.souls} souls.`);
  const lockDeep = new Set<string>();
  for (const l of locks) {
    for (const c of deep(l.key)) {
      if (locks.some((o) => o.key === c)) return bad(`Locked ${l.name} already includes its component ${itemByKey.get(c)?.name ?? c} (a component and its upgrade cannot both be owned).`);
      lockDeep.add(c);
    }
  }
  const lockCost = locks.reduce((a, l) => a + l.cost, 0);
  if (lockCost > req.souls) return bad(`The locked items cost ${lockCost} souls, over the budget of ${req.souls}.`);
  const lockKeys = new Set(locks.map((l) => l.key));
  const lockedGreens = locks.filter((l) => l.slot === 'vitality').length;

  // pool: not excluded, modelled, not locked, no conflict with a lock, affordable
  const pool = dataset.items.filter((i) => {
    if (excluded.has(i.key) || lockKeys.has(i.key) || i.modelStatus === 'unmodelled') return false;
    if (lockDeep.has(i.key)) return false; // a component of a locked item
    if (deep(i.key).some((c) => lockKeys.has(c))) return false; // an upgrade whose component is locked
    return i.cost <= req.souls - lockCost;
  });

  // green quota: the cheapest extra greens must fit the slots and the budget
  const needGreens = Math.max(0, req.minGreen - lockedGreens);
  if (needGreens > 0) {
    const costs = pool.filter((i) => i.slot === 'vitality').map((i) => i.cost).sort((a, b) => a - b);
    if (costs.length < needGreens) return bad(`The green minimum of ${req.minGreen} cannot be met: only ${costs.length + lockedGreens} green items are available.`);
    if (locks.length + needGreens > slots) return bad(`The green minimum of ${req.minGreen} plus ${locks.length} locked items needs more than the ${slots} slots available.`);
    const greenCost = costs.slice(0, needGreens).reduce((a, c) => a + c, 0);
    if (lockCost + greenCost > req.souls) return bad(`The green minimum of ${req.minGreen} needs at least ${lockCost + greenCost} souls (locks included), over the budget of ${req.souls}.`);
  }

  // measure-irrelevant pruning (spec 5.1). Greens always stay.
  const ctx: RelevanceContext = {
    weaponFeedsCombo: heroScalesWithWeapon(dataset, req.heroKey) || itemsHaveHitPctProcs(pool),
    needsDefence: req.minEhp !== undefined,
  };
  const relevant = pool.filter((i) => i.slot === 'vitality' || isItemRelevant(i, req.measure.kind, ctx));

  // exact dominance: same slot and cost; every relevant (and defensive) stat no better; B's conflicts fit inside A's
  const stats = relevantStats(req.measure.kind, ctx);
  const compared = (k: string): boolean => {
    const stat = k.split('|')[0] as StatKey;
    return stats.has(stat) || DEFENSIVE_STATS.has(stat);
  };
  const neighbours = new Map<string, Set<string>>();
  for (const i of dataset.items) {
    const set = neighbours.get(i.key) ?? new Set<string>();
    for (const c of deep(i.key)) {
      set.add(c);
      (neighbours.get(c) ?? neighbours.set(c, new Set()).get(c)!).add(i.key);
    }
    neighbours.set(i.key, set);
  }
  const plain = new Map(relevant.map((i) => [i.key, plainStats(i)] as const));
  const dominates = (b: Item, a: Item): boolean => {
    const pb = plain.get(b.key);
    const pa = plain.get(a.key);
    if (!pb || !pa || a.slot !== b.slot || a.cost !== b.cost) return false;
    const nb = neighbours.get(b.key) ?? new Set<string>();
    const na = neighbours.get(a.key) ?? new Set<string>();
    for (const x of nb) if (!na.has(x) && x !== a.key) return false;
    let strictly = false;
    for (const k of new Set([...pa.keys(), ...pb.keys()])) {
      if (!compared(k)) continue;
      const va = pa.get(k) ?? 0;
      const vb = pb.get(k) ?? 0;
      if (vb < va) return false;
      if (vb > va) strictly = true;
    }
    if (!strictly && b.key >= a.key) return false; // exact ties: the lowest key survives
    return true;
  };
  const kept = relevant.filter((a) => !relevant.some((b) => b.key !== a.key && dominates(b, a)));

  const candidates = kept.map(toCandidate);
  const locked = locks.map(toCandidate);
  const byKey: Record<string, Candidate> = {};
  for (const c of [...candidates, ...locked]) byKey[c.key] = c;
  return { req, boons: level.boons, abilityPoints: level.abilityPoints, unlocks: level.abilityUnlocks, slots, candidates, locked, byKey };
}
