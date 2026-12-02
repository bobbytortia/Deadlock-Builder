import { describe, expect, it } from 'vitest';
import { computeBuild, measure } from '@dbm/engine';
import { STAGES } from '@dbm/builds';
import type { Dataset } from '@dbm/schema';
import { bestTiers, breakdown, buildProblem, buyOrder, describeItem, STAT_KEYS, PROFILE_KINDS, toInput } from '../src/index.ts';
import type { BuyStage, Problem, Scored } from '../src/index.ts';
import { loadDataset, req } from './helpers.ts';

const ds = loadDataset();
const problemOn = (d: Dataset, o: Parameters<typeof req>[0] = {}): Problem => {
  const p = buildProblem(d, req(o));
  if ('status' in p) throw new Error(p.reason);
  return p;
};
const problem = (o: Parameters<typeof req>[0] = {}): Problem => problemOn(ds, o);
const finalFor = (d: Dataset, p: Problem, items: string[]): Scored => {
  const t = bestTiers(d, p, items, 'exhaustive');
  return { items, abilities: t.abilities, value: t.value, ehp: 0 };
};
const orderOn = (d: Dataset, p: Problem, f: Scored): BuyStage[] => {
  const o = buyOrder(d, p, f);
  if ('status' in o) throw new Error(o.reason);
  return o;
};
// burst_fire is bought from rapid_rounds; titan_round from clip_size
const ITEMS = ['upgrade_burst_fire', 'upgrade_titan_round', 'upgrade_headshot_booster', 'upgrade_close_range'];
const item = (k: string) => ds.items.find((i) => i.key === k)!;
const cost = (k: string) => item(k).cost;

describe('buyOrder', () => {
  const p = problem({ souls: 9000 });
  const final = finalFor(ds, p, ITEMS);
  const order = orderOn(ds, p, final);

  it('purchases mirror bought, net spend equals owned value, and an upgrade replaces its component', () => {
    let spent = 0;
    for (const s of order) {
      expect(s.purchases.map((x) => x.key)).toEqual(s.bought);
      spent += s.purchases.reduce((a, x) => a + x.price, 0);
      expect(spent).toBe(s.items.reduce((a, k) => a + cost(k), 0));
    }
    const all = order.flatMap((s) => s.purchases);
    const up = all.find((x) => x.replaces.length > 0);
    expect(up).toBeDefined();
    const comp = up!.replaces[0]!;
    expect(all.findIndex((x) => x.key === comp)).toBeLessThan(all.indexOf(up!));
    expect(up!.price).toBe(cost(up!.key) - up!.replaces.reduce((a, k) => a + cost(k), 0));
    expect(order.filter((s, i) => i > 0 && s.souls === order[i - 1]!.souls).every((s) => s.purchases.length === 0)).toBe(true);
  });

  it("covers the five stages, capped at the souls, within each stage's slots and budget", () => {
    expect(order.map((s) => s.stage)).toEqual(STAGES.map((s) => s.id));
    expect(order.map((s) => s.souls)).toEqual([3000, 9000, 9000, 9000, 9000]);
    for (const s of order) {
      expect(s.items.length).toBeLessThanOrEqual(9);
      expect(s.items.reduce((a, k) => a + cost(k), 0)).toBeLessThanOrEqual(s.souls);
    }
  });

  it('buys a component before its upgrade (the upgrade replaces it, never both owned)', () => {
    for (const s of order) for (const k of s.items) for (const c of item(k).components) expect(s.items).not.toContain(c);
    // lane (3000 souls) cannot afford burst_fire (3200) outright, so it is not owned there
    expect(order[0]!.items).not.toContain('upgrade_burst_fire');
    // replaying the purchase log: an upgrade's purchase consumes its owned components and the total stays within the souls
    let owned: string[] = [];
    for (const s of order) {
      for (const y of s.bought) {
        const comps = new Set(item(y).components);
        owned = [...owned.filter((o) => !comps.has(o)), y];
        expect(owned.reduce((a, k) => a + cost(k), 0)).toBeLessThanOrEqual(s.souls);
      }
      expect([...owned].sort()).toEqual([...s.items].sort());
    }
  });

  it('final stage equals the final build and is flagged complete', () => {
    const last = order[4]!;
    expect([...last.items].sort()).toEqual([...ITEMS].sort());
    expect(last.abilities).toEqual(final.abilities);
    expect(last.value).toBe(final.value);
    expect(last.complete).toBe(true);
  });

  it("each stage value is the measure of its items under its own boons and points", () => {
    const early = order[1]!;
    const stageP = problem({ souls: early.souls });
    expect(early.value).toBeCloseTo(measure(ds, toInput(stageP, early.items, early.abilities), { kind: 'weapon' }), 6);
  });

  it('a smaller budget caps the stages and still ends on the final build', () => {
    const p2 = problem({ souls: 2400 });
    const f2 = finalFor(ds, p2, ['upgrade_close_range', 'upgrade_headshot_booster', 'upgrade_clip_size']);
    const o2 = orderOn(ds, p2, f2);
    expect(o2.map((s) => s.souls)).toEqual([2400, 2400, 2400, 2400, 2400]);
    expect([...o2[4]!.items].sort()).toEqual([...f2.items].sort());
  });

  it('skips a negative-gain item in a stage before the final one, then buys it in the final stage', () => {
    const bad = structuredClone(ds);
    const it = bad.items.find((i) => i.key === 'upgrade_close_range')!;
    it.modifiers = [{ ...it.modifiers[0]!, stat: 'weapon_damage_pct', value: { const: -50 }, condition: null, scope: 'all', target: 'self' }];
    const pb = problemOn(bad, { souls: 9000 });
    const fb = finalFor(bad, pb, ITEMS);
    const o = orderOn(bad, pb, fb);
    expect(o[0]!.souls).toBe(3000);
    expect(o[0]!.items).not.toContain('upgrade_close_range');
    expect(o[4]!.items).toContain('upgrade_close_range');
  });

  it('holds the green quota at each stage (minGreen 3 at 48,600: Lane >= 1, Mid >= 2, Full 3)', () => {
    const greens = ds.items.filter((i) => i.slot === 'vitality' && i.tier === 1 && i.components.length === 0 && i.modelStatus !== 'unmodelled').slice(0, 3).map((i) => i.key);
    const pg = problem({ souls: 48600, minGreen: 3 });
    const fg = finalFor(ds, pg, [...ITEMS, ...greens]);
    const o = orderOn(ds, pg, fg);
    const g = (s: BuyStage) => s.items.filter((k) => item(k).slot === 'vitality').length;
    expect(g(o[0]!)).toBeGreaterThanOrEqual(1);
    expect(g(o[1]!)).toBeGreaterThanOrEqual(1); // ceil(3 * 9000 / 48600) = 1
    expect(g(o[2]!)).toBeGreaterThanOrEqual(2);
    expect(g(o[3]!)).toBeGreaterThanOrEqual(2);
    expect(g(o[4]!)).toBe(3);
    expect(o[0]!.greens).toBe(g(o[0]!));
  });

  it('returns an infeasible result instead of throwing when a stage problem cannot be built', () => {
    const broken = { ...p, req: { ...p.req, heroKey: 'hero_nope' } };
    const o = buyOrder(ds, broken, final);
    expect('status' in o && o.status).toBe('infeasible');
  });
});

describe('breakdown', () => {
  const p = problem({ souls: 9000 });
  const final = finalFor(ds, p, ITEMS);
  const order = orderOn(ds, p, final);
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

  const sums = (rep: ReturnType<typeof computeBuild>, slot: number) => {
    let use: number | null = null;
    let sec: number | null = null;
    let cd: number | null = null;
    for (const s of rep.sources) {
      if (s.origin.kind !== 'ability' || s.origin.slot !== slot) continue;
      if (s.perUse !== null) use = (use ?? 0) + s.perUse;
      const ps = s.sustainedPerSecond ?? s.perSecond;
      if (ps !== null) sec = (sec ?? 0) + ps;
      if (s.cooldownSeconds !== null) cd = cd === null ? s.cooldownSeconds : Math.min(cd, s.cooldownSeconds);
    }
    return { use, sec, cd };
  };

  it('ability deltas equal per-row differences (per use, per second, cooldown), and the 1% filter excludes small changes', () => {
    const sp = problem({ souls: 18000, measure: { kind: 'combo' } });
    const items = ['upgrade_soaring_spirit', 'upgrade_magic_tempo', 'upgrade_close_range'];
    const f = finalFor(ds, sp, items);
    const out = breakdown(ds, sp, f, orderOn(ds, sp, f));
    const withRep = computeBuild(ds, toInput(sp, items, f.abilities));
    let listed = 0;
    let excluded = 0;
    for (const r of out) {
      const woRep = computeBuild(ds, toInput(sp, items.filter((k) => k !== r.key), f.abilities));
      for (const slot of [1, 2, 3, 4] as const) {
        const x = sums(withRep, slot);
        const y = sums(woRep, slot);
        const row = r.abilities.find((a) => a.slot === slot);
        const pu = x.use !== null && y.use ? ((x.use - y.use) / Math.abs(y.use)) * 100 : null;
        const ps = x.sec !== null && y.sec ? ((x.sec - y.sec) / Math.abs(y.sec)) * 100 : null;
        const cdPct = x.cd !== null && y.cd ? (Math.abs(x.cd - y.cd) / y.cd) * 100 : 0;
        if (row) {
          listed++;
          if (row.perUseDeltaPct !== null) expect(row.perUseDeltaPct).toBeCloseTo(pu!, 6);
          if (row.perSecondDeltaPct !== null) expect(row.perSecondDeltaPct).toBeCloseTo(ps!, 6);
          if (x.cd !== null && y.cd !== null) expect(row.cooldownDeltaS).toBeCloseTo(x.cd - y.cd, 6);
        } else if (x.use !== null) {
          excluded++;
          expect(Math.abs(pu ?? 0)).toBeLessThanOrEqual(1);
          expect(Math.abs(ps ?? 0)).toBeLessThanOrEqual(1);
          expect(cdPct).toBeLessThanOrEqual(1);
        }
      }
    }
    expect(listed).toBeGreaterThan(0);
    expect(excluded).toBeGreaterThan(0); // a weapon item leaves some abilities unchanged
  });

  it("reports the ability's own cooldown change (Magic Tempo shortens Napalm's cooldown)", () => {
    const sp = problem({ souls: 18000, measure: { kind: 'combo' } });
    const items = ['upgrade_soaring_spirit', 'upgrade_magic_tempo'];
    const f = finalFor(ds, sp, items);
    const out = breakdown(ds, sp, f, orderOn(ds, sp, f));
    const tempo = out.find((r) => r.key === 'upgrade_magic_tempo')!;
    const napalm = tempo.abilities.find((a) => a.slot === 1)!;
    expect(napalm.cooldownDeltaS).toBeLessThan(0);
    expect(napalm.perSecondDeltaPct).toBeGreaterThan(napalm.perUseDeltaPct!);
  });

  it('marks an ability that dealt no damage before the item as newDamage (percentages null)', () => {
    const z = structuredClone(ds);
    const napalm = z.abilities.find((a) => a.heroKey === 'hero_inferno' && a.slot === 1)!;
    const sp = problemOn(z, { souls: 18000, measure: { kind: 'combo' } });
    // the damage resolves below 0 (clamped to 0) without the item and above 0 with it
    const sp0 = computeBuild(z, toInput(sp, [], ['locked', 'locked', 'locked', 'locked'])).stats.spirit_power.value;
    napalm.props.Damage!.value.base = -0.6 * sp0 - 1;
    const items = ['upgrade_soaring_spirit'];
    const f = finalFor(z, sp, items);
    const out = breakdown(z, sp, f, orderOn(z, sp, f));
    const row = out[0]!.abilities.find((a) => a.slot === 1)!;
    expect(row.newDamage).toBe(true);
    expect(row.perUseDeltaPct).toBeNull();
    expect(row.perSecondDeltaPct).toBeNull();
  });

  const stage = (id: BuyStage['stage'], bought: string[], items: string[]): BuyStage => ({ stage: id, souls: 9000, items, bought, purchases: bought.map((key) => ({ key, price: 0, replaces: [] })), abilities: final.abilities, value: 0, greens: 0, complete: false });

  it('threshold text names the step crossed (weapon 4,800: +18% → +46%)', () => {
    const items = ['upgrade_rapid_rounds', 'upgrade_clip_size', 'upgrade_close_range', 'upgrade_headshot_booster', 'upgrade_pristine_emblem'];
    const o = [stage('lane', ['upgrade_rapid_rounds', 'upgrade_clip_size', 'upgrade_close_range', 'upgrade_headshot_booster'], items.slice(0, 4)), stage('early', ['upgrade_pristine_emblem'], items)];
    const out = breakdown(ds, p, { ...final, items }, [...o, stage('mid', [], items), stage('late', [], items), stage('full', [], items)]);
    const emblem = out.find((r) => r.key === 'upgrade_pristine_emblem')!;
    expect(emblem.thresholds.some((t) => t.includes('4,800') && t.includes('+18% → +46% weapon damage'))).toBe(true);
  });

  it('an upgrade whose component was bought in the same stage is credited only with its own extra spend', () => {
    // 4 x 800 + rapid_rounds = 4,000 weapon spend, then pristine_emblem (1,600) replaces high_velocity_mag (800): 4,000 -> 4,800
    const bought = ['upgrade_high_velocity_mag', 'upgrade_clip_size', 'upgrade_close_range', 'upgrade_headshot_booster', 'upgrade_rapid_rounds', 'upgrade_pristine_emblem'];
    const items = ['upgrade_clip_size', 'upgrade_close_range', 'upgrade_headshot_booster', 'upgrade_rapid_rounds', 'upgrade_pristine_emblem'];
    const out = breakdown(ds, p, { ...final, items }, [stage('lane', bought, items), stage('early', [], items), stage('mid', [], items), stage('late', [], items), stage('full', [], items)]);
    const emblem = out.find((r) => r.key === 'upgrade_pristine_emblem')!;
    expect(emblem.thresholds).toHaveLength(1);
    expect(emblem.thresholds[0]).toContain('4,800');
    // and with its component bought at spend 0 -> 800 -> upgrade 800 -> 1,600: crosses 800 and 1,600
    const solo = out.find((r) => r.key === 'upgrade_clip_size')!;
    expect(solo.thresholds).toHaveLength(1);
    expect(solo.thresholds[0]).toContain('1,600');
  });
});

describe('describe', () => {
  it('covers every StatKey and profile kind used in the data (no "unknown")', () => {
    const stats = new Set<string>();
    const kinds = new Set<string>();
    for (const i of ds.items) {
      for (const m of i.modifiers) stats.add(m.stat);
      for (const d of i.damage) kinds.add(d.kind);
      for (const line of describeItem(i)) expect(line).not.toMatch(/unknown|undefined|NaN|\[object/i);
    }
    for (const s of stats) expect(STAT_KEYS).toContain(s);
    for (const k of kinds) expect(PROFILE_KINDS).toContain(k);
    expect(kinds.size).toBeGreaterThan(3);
  });

  it("includes the item's own description text when the data has one", () => {
    const withDesc = ds.items.find((i) => i.description)!;
    expect(describeItem(withDesc)[0]).toBe(withDesc.description);
    const none = ds.items.find((i) => !i.description && (i.modifiers.length || i.damage.length))!;
    expect(describeItem(none).length).toBeGreaterThan(0);
  });

  it('names conditions by their labels, global ones included, never by raw id (UI review E3)', () => {
    const shield = ds.items.find((i) => i.key === 'upgrade_regenerating_bullet_shield')!; // weapon damage while global.self_health_high
    const lines = describeItem(shield, ds.globalConditions);
    expect(lines.some((l) => l.includes('while Your health is above the item thresholds'))).toBe(true);
    // every condition-bearing line of every item reads a label, never an id
    for (const i of ds.items) for (const l of describeItem(i, ds.globalConditions)) expect(l).not.toMatch(/\b(global|item|ability)\.[a-z0-9_]+/);
    // an id the data has no definition for falls back to a prettified id
    const m = { ...shield.modifiers.find((x) => x.condition !== null)!, condition: 'item.upgrade_regenerating_bullet_shield.some_missing_state' };
    const orphan = { ...shield, modifiers: [m] };
    expect(describeItem(orphan, ds.globalConditions).join(' ')).toContain('while some missing state');
  });

  it('breakdown describes items with the global condition labels', () => {
    const p = buildProblem(ds, req({ souls: 9000, locks: ['upgrade_regenerating_bullet_shield'] }));
    if ('status' in p) throw new Error(p.reason);
    const build: Scored = { items: ['upgrade_regenerating_bullet_shield'], abilities: ['locked', 'locked', 'locked', 'locked'], value: 0, ehp: 0 };
    const order = buyOrder(ds, p, build);
    if ('status' in order) throw new Error(order.reason);
    const rows = breakdown(ds, p, build, order);
    expect(rows[0]!.describes.join(' ')).toContain('Your health is above the item thresholds');
    expect(rows[0]!.describes.join(' ')).not.toContain('global.');
  });

  it('every item with modifiers or damage yields a line for each', () => {
    for (const i of ds.items) if (i.modifiers.length + i.damage.length > 0) expect(describeItem(i).length).toBeGreaterThanOrEqual(i.modifiers.length + i.damage.length);
  });
});
