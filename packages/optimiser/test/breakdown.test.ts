import { describe, expect, it } from 'vitest';
import { computeBuild, measure } from '@dbm/engine';
import { STAGES } from '@dbm/builds';
import { bestTiers, breakdown, buildProblem, buyOrder, describeItem, STAT_KEYS, PROFILE_KINDS, toInput } from '../src/index.ts';
import type { Problem, Scored } from '../src/index.ts';
import { loadDataset, req } from './helpers.ts';

const ds = loadDataset();
const problem = (o: Parameters<typeof req>[0] = {}): Problem => {
  const p = buildProblem(ds, req(o));
  if ('status' in p) throw new Error(p.reason);
  return p;
};
const finalFor = (p: Problem, items: string[]): Scored => {
  const t = bestTiers(ds, p, items, 'exhaustive');
  return { items, abilities: t.abilities, value: t.value, ehp: 0 };
};
// burst_fire is bought from rapid_rounds; titan_round from clip_size
const ITEMS = ['upgrade_burst_fire', 'upgrade_titan_round', 'upgrade_headshot_booster', 'upgrade_close_range'];
const cost = (k: string) => ds.items.find((i) => i.key === k)!.cost;

describe('buyOrder', () => {
  const p = problem({ souls: 9000 });
  const final = finalFor(p, ITEMS);
  const order = buyOrder(ds, p, final);

  it('covers the five stages, capped at the souls, within each stage\'s slots and budget', () => {
    expect(order.map((s) => s.stage)).toEqual(STAGES.map((s) => s.id));
    expect(order.map((s) => s.souls)).toEqual([3000, 9000, 9000, 9000, 9000]);
    for (const s of order) {
      expect(s.items.length).toBeLessThanOrEqual(9);
      expect(s.items.reduce((a, k) => a + cost(k), 0)).toBeLessThanOrEqual(s.souls);
    }
  });

  it('buys a component before its upgrade (the upgrade replaces it, never both owned)', () => {
    for (const s of order) {
      for (const k of s.items) {
        const comps = ds.items.find((i) => i.key === k)!.components;
        for (const c of comps) expect(s.items).not.toContain(c);
      }
    }
    // lane (3000 souls) cannot hold all four finished items, so some are still components or missing
    expect(order[0]!.items.reduce((a, k) => a + cost(k), 0)).toBeLessThanOrEqual(3000);
    const everOwned = new Set(order.flatMap((s) => s.items));
    expect(order[0]!.items.length).toBeGreaterThan(0);
    expect([...everOwned].some((k) => ['upgrade_rapid_rounds', 'upgrade_clip_size'].includes(k)) || order[0]!.items.every((k) => ITEMS.includes(k))).toBe(true);
  });

  it('final stage equals the final build', () => {
    const last = order[4]!;
    expect([...last.items].sort()).toEqual([...ITEMS].sort());
    expect(last.abilities).toEqual(final.abilities);
    expect(last.value).toBe(final.value);
  });

  it('each stage value is the measure of its items under its own boons and points', () => {
    const early = order[1]!;
    const stageP = problem({ souls: early.souls });
    expect(early.value).toBeCloseTo(measure(ds, toInput(stageP, early.items, early.abilities), { kind: 'weapon' }) /* weapon measure */, -3);
  });

  it('a smaller budget caps the stages and still ends on the final build', () => {
    const p2 = problem({ souls: 2400 });
    const f2 = finalFor(p2, ['upgrade_close_range', 'upgrade_headshot_booster', 'upgrade_clip_size']);
    const o2 = buyOrder(ds, p2, f2);
    expect(o2.map((s) => s.souls)).toEqual([2400, 2400, 2400, 2400, 2400]);
    expect([...o2[4]!.items].sort()).toEqual([...f2.items].sort());
  });
});

describe('breakdown', () => {
  const p = problem({ souls: 9000 });
  const final = finalFor(p, ITEMS);
  const order = buyOrder(ds, p, final);
  const rows = breakdown(ds, p, final, order);

  it('one row per item with its stage', () => {
    expect(rows.map((r) => r.key)).toEqual(ITEMS);
    for (const r of rows) expect(order.find((s) => s.items.includes(r.key))!.stage).toBe(r.stage);
  });

  it('added equals measure(build) − measure(build without item), tiers re-optimised', () => {
    for (const r of rows) {
      const without = ITEMS.filter((k) => k !== r.key);
      const alt = bestTiers(ds, p, without, 'exhaustive');
      const a = measure(ds, toInput(p, ITEMS, final.abilities), { kind: 'weapon' });
      const b = measure(ds, toInput(p, without, alt.abilities), { kind: 'weapon' });
      expect(r.added.value).toBeCloseTo(a - b, 6);
      expect(r.added.pct).toBeCloseTo(((a - b) / b) * 100, 6);
    }
  });

  it('ability deltas equal per-row differences, and only changes above 1% are listed', () => {
    // a spirit build: Infernus abilities respond to spirit power and cooldown items
    const sp = problem({ souls: 18000, measure: { kind: 'combo' } });
    const items = ['upgrade_soaring_spirit', 'upgrade_magic_tempo', 'upgrade_improved_spirit'];
    const f = finalFor(sp, items);
    const o = buyOrder(ds, sp, f);
    const out = breakdown(ds, sp, f, o);
    const sum = (rep: ReturnType<typeof computeBuild>, slot: number) => {
      let n: number | null = null;
      for (const s of rep.sources) if (s.origin.kind === 'ability' && s.origin.slot === slot && s.perUse !== null) n = (n ?? 0) + s.perUse;
      return n;
    };
    const withRep = computeBuild(ds, toInput(sp, items, f.abilities));
    let seen = 0;
    for (const r of out) {
      const woRep = computeBuild(ds, toInput(sp, items.filter((k) => k !== r.key), f.abilities));
      for (const a of r.abilities) {
        seen++;
        const x = sum(withRep, a.slot);
        const y = sum(woRep, a.slot);
        if (a.perUseDeltaPct !== null) expect(a.perUseDeltaPct).toBeCloseTo(((x! - y!) / y!) * 100, 6);
        expect(Math.abs(a.perUseDeltaPct ?? 0) > 1 || a.cooldownDeltaS !== null).toBe(true);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('threshold text names the step crossed (weapon 4,800: +18% → +46%)', () => {
    const o = [
      { stage: 'lane' as const, souls: 3200, items: ['upgrade_rapid_rounds', 'upgrade_clip_size', 'upgrade_close_range', 'upgrade_headshot_booster'], abilities: final.abilities, value: 0 },
      { stage: 'early' as const, souls: 9000, items: ['upgrade_rapid_rounds', 'upgrade_clip_size', 'upgrade_close_range', 'upgrade_headshot_booster', 'upgrade_pristine_emblem'], abilities: final.abilities, value: 0 },
    ];
    // 3,200 of weapon items owned; the next item, 1,600, takes spend to 4,800
    const f = { ...final, items: o[1]!.items };
    const out = breakdown(ds, p, f, [...o, ...o.slice(1), ...o.slice(1), ...o.slice(1)]);
    const emblem = out.find((r) => r.key === 'upgrade_pristine_emblem')!;
    expect(emblem.thresholds.some((t) => t.includes('4,800') && t.includes('+18% → +46% weapon damage'))).toBe(true);
  });
});

describe('describe', () => {
  it('covers every StatKey and profile kind used in the data (no "unknown")', () => {
    const stats = new Set<string>();
    const kinds = new Set<string>();
    for (const i of ds.items) {
      for (const m of i.modifiers) stats.add(m.stat);
      for (const d of i.damage) kinds.add(d.kind);
      for (const line of describeItem(i)) {
        expect(line).not.toMatch(/unknown|undefined|NaN|\[object/i);
      }
    }
    for (const s of stats) expect(STAT_KEYS).toContain(s);
    for (const k of kinds) expect(PROFILE_KINDS).toContain(k);
    expect(kinds.size).toBeGreaterThan(3);
  });

  it("includes the item's own description text when the data has one", () => {
    const withDesc = ds.items.find((i) => i.description)!;
    expect(describeItem(withDesc)[0]).toBe(withDesc.description);
    const none = ds.items.find((i) => !i.description && (i.modifiers.length || i.damage.length));
    if (none) expect(describeItem(none).length).toBeGreaterThan(0);
  });

  it('every item with modifiers or damage yields lines', () => {
    for (const i of ds.items) if (i.modifiers.length + i.damage.length > 0) expect(describeItem(i).length).toBeGreaterThanOrEqual(i.modifiers.length + i.damage.length);
  });
});
