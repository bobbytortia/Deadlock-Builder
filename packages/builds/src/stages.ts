/** Stage walker: turns a community build into five snapshots by total souls (spec §6). Pure. */
import type { AbilityState, CommunityBuild, Dataset, StageId } from '@dbm/schema';

type Level = Dataset['levels'][number];
type Item = Dataset['items'][number];

/** Stage table (spec §6.1). */
export const STAGES: ReadonlyArray<{ id: StageId; label: string; souls: number }> = [
  { id: 'lane', label: 'Lane', souls: 3000 },
  { id: 'early', label: 'Early', souls: 9000 },
  { id: 'mid', label: 'Mid', souls: 18000 },
  { id: 'late', label: 'Late', souls: 32000 },
  { id: 'full', label: 'Full', souls: 48600 },
];

const SLOTS = 12;

/** The last `levels` row whose soul threshold is at most `souls`. */
export function levelAtSouls(levels: Dataset['levels'], souls: number): Level {
  let best: Level | undefined;
  for (const l of levels) if (l.souls <= souls && (best === undefined || l.level > best.level)) best = l;
  if (best === undefined) {
    const first = levels[0];
    if (first === undefined) throw new Error('dataset has no levels');
    return first;
  }
  return best;
}

export interface Stage {
  id: StageId;
  souls: number;
  boons: number;
  items: string[];
  abilities: [AbilityState, AbilityState, AbilityState, AbilityState];
  spent: number;
  unknownItemIds: number[];
  abilityOrderUnavailable: boolean;
}

export interface WalkOptions {
  includeCategories?: ReadonlySet<string>;
}

interface Walk {
  sequence: number[];
  skippedCategories: string[];
  itemById: Map<number, Item>;
  tree: (key: string) => Set<string>;
  hero: Dataset['heroes'][number] | undefined;
}

function prepareWalk(dataset: Dataset, build: CommunityBuild, opts: WalkOptions): Walk {
  const include = opts.includeCategories ?? new Set<string>();
  const skippedCategories: string[] = [];
  const sequence: number[] = [];
  // Spec §6.2 steps 1-2 (A18: author order is purchase order; A19: optional categories skipped).
  for (const c of build.categories) {
    if (c.optional && !include.has(c.name)) {
      skippedCategories.push(c.name);
      continue;
    }
    for (const it of c.items) sequence.push(it.itemId);
  }

  const itemById = new Map<number, Item>(dataset.items.map((i) => [i.id, i]));
  const itemByKey = new Map<string, Item>(dataset.items.map((i) => [i.key, i]));
  // Full component tree (transitive) of each item, by key, excluding the item itself.
  const treeCache = new Map<string, Set<string>>();
  const tree = (key: string): Set<string> => {
    const hit = treeCache.get(key);
    if (hit) return hit;
    const out = new Set<string>();
    treeCache.set(key, out);
    for (const c of itemByKey.get(key)?.components ?? []) {
      out.add(c);
      for (const d of tree(c)) out.add(d);
    }
    return out;
  };
  const hero = dataset.heroes.find((h) => h.id === build.heroId);
  return { sequence, skippedCategories, itemById, tree, hero };
}

export function walkStages(
  dataset: Dataset,
  build: CommunityBuild,
  opts: WalkOptions = {},
): { stages: Stage[]; skippedCategories: string[] } {
  const w = prepareWalk(dataset, build, opts);
  return {
    stages: STAGES.map((st) => walkOne(dataset, build, w.hero, w.sequence, w.itemById, w.tree, st)),
    skippedCategories: w.skippedCategories,
  };
}

/** One snapshot at any soul total (lane mode, spec lane-mode §5.1): the same walk as a stage, with id `lane`. */
export function walkToSouls(dataset: Dataset, build: CommunityBuild, souls: number, opts: WalkOptions = {}): Stage {
  const w = prepareWalk(dataset, build, opts);
  return walkOne(dataset, build, w.hero, w.sequence, w.itemById, w.tree, { id: 'lane', souls });
}

function walkOne(
  dataset: Dataset,
  build: CommunityBuild,
  hero: Dataset['heroes'][number] | undefined,
  sequence: number[],
  itemById: Map<number, Item>,
  tree: (key: string) => Set<string>,
  st: { id: StageId; souls: number },
): Stage {
  const level = levelAtSouls(dataset.levels, st.souls);
  const slots: Array<{ item: Item; order: number } | null> = [];
  const unknown: number[] = [];
  let spent = 0;
  let order = 0;

  for (const id of sequence) {
    const item = itemById.get(id);
    if (item === undefined) {
      // Spec §6.2 step 3: unknown items are skipped and listed.
      if (!unknown.includes(id)) unknown.push(id);
      continue;
    }
    // ASSUMPTION(A18): an owned item, or anything in the component tree of an owned item, is skipped.
    if (slots.some((s) => s !== null && (s.item.key === item.key || tree(s.item.key).has(item.key)))) continue;

    // Every owned item anywhere in the incoming item's component tree is consumed; price is the difference
    // (spec §6.2 step 3). Indices sorted earliest-bought first.
    const incoming = tree(item.key);
    const consumed: number[] = [];
    slots.forEach((s, i) => {
      if (s !== null && incoming.has(s.item.key)) consumed.push(i);
    });
    consumed.sort((x, y) => slots[x]!.order - slots[y]!.order);
    const price = item.cost - consumed.reduce((a, i) => a + slots[i]!.item.cost, 0);
    // ASSUMPTION(A18): stop at the first unaffordable item; never skip ahead.
    // Affordability is checked before any sell refund, so a refund never funds its own purchase (conservative, by ruling).
    if (spent + price > st.souls) break;

    if (consumed.length > 0) {
      // The upgrade takes the earliest-bought consumed item's slot; the other consumed items free theirs.
      const [first, ...rest] = consumed;
      for (const i of rest) slots[i] = null;
      slots[first!] = { item, order: order++ };
    } else {
      let empty = slots.findIndex((s) => s === null);
      if (empty < 0 && slots.length < SLOTS) empty = slots.length;
      if (empty < 0) {
        // ASSUMPTION(A20): full slots sell the lowest-tier owned item (earliest bought on a tie) for floor(cost / 2).
        // No owned item is in the incoming item's tree here, since those would have been consumed above.
        let sell = -1;
        slots.forEach((s, i) => {
          if (s === null) return;
          const cur = sell < 0 ? null : slots[sell]!;
          if (cur === null || s.item.tier < cur.item.tier || (s.item.tier === cur.item.tier && s.order < cur.order)) sell = i;
        });
        spent -= Math.floor(slots[sell]!.item.cost / 2);
        empty = sell;
      }
      slots[empty] = { item, order: order++ };
    }
    spent += price;
  }

  const { abilities, unavailable } = walkAbilities(dataset, build, hero, level);
  return {
    id: st.id,
    souls: st.souls,
    boons: level.boons,
    items: slots.filter((s): s is { item: Item; order: number } => s !== null).map((s) => s.item.key),
    abilities,
    spent,
    unknownItemIds: unknown,
    abilityOrderUnavailable: unavailable,
  };
}

function walkAbilities(
  dataset: Dataset,
  build: CommunityBuild,
  hero: Dataset['heroes'][number] | undefined,
  level: Level,
): { abilities: Stage['abilities']; unavailable: boolean } {
  const state: AbilityState[] = ['locked', 'locked', 'locked', 'locked'];
  const abilityKeys = hero?.abilityKeys ?? [];
  const abs = abilityKeys.map((k) => dataset.abilities.find((a) => a.key === k));
  const ids = abs.map((a) => a?.id ?? null);
  const slotOf = new Map<number, number>();
  ids.forEach((id, i) => {
    if (id !== null) slotOf.set(id, i);
  });
  // ASSUMPTION(A21): fall back when ids are null/unknown or no order exists; unlock by slot, no upgrades.
  const unavailable =
    abilityKeys.length !== 4 ||
    ids.some((i) => i === null) ||
    build.abilityOrder.length === 0 ||
    build.abilityOrder.some((s) => !slotOf.has(s.abilityId));

  if (unavailable) {
    for (let i = 0; i < Math.min(4, level.abilityUnlocks); i++) state[i] = 0;
    return { abilities: state as Stage['abilities'], unavailable: true };
  }

  let unlocks = 0;
  let points = 0;
  for (const step of build.abilityOrder) {
    const slot = slotOf.get(step.abilityId)!;
    const cur = state[slot]!;
    if (step.kind === 'unlock') {
      if (cur !== 'locked' || unlocks + 1 > level.abilityUnlocks) continue;
      state[slot] = 0;
      unlocks++;
    } else {
      if (cur === 'locked' || cur >= 3) continue;
      // Tier cost from our dataset (not the API's delta): upgrades[cur] is the cost of reaching tier cur + 1.
      const cost = abs[slot]!.upgrades[cur as 0 | 1 | 2].cost;
      if (points + cost > level.abilityPoints) continue;
      points += cost;
      state[slot] = (cur + 1) as AbilityState;
    }
  }
  return { abilities: state as Stage['abilities'], unavailable: false };
}
