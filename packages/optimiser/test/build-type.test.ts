/**
 * M43 (A135) in the optimiser: the fight measure with a build type. The bound applies the measure's own 0/1 delivery weights
 * (`deliveryWeight`), so "proven" stays truthful per build type: brute force and the bound property run once per type.
 */
import { describe, expect, it } from 'vitest';
import { fightDamage, measure } from '@dbm/engine';
import type { BuildType, Dataset, MeasureSpec } from '@dbm/schema';
import { boundWith, bruteForce, buildProblem, compatible, isSearchFeasible, optimise, phase1, phase2, prepareBound, scoringView, toInput } from '../src/index.ts';
import type { OptimiseRequest, Problem, Scored } from '../src/index.ts';
import { loadDataset, req, SETTINGS } from './helpers.ts';
import { rng, runBoundProperty } from './boundProperty.ts';

const ds = loadDataset();
const NONE: Scored['abilities'] = ['locked', 'locked', 'locked', 'locked'];
const fight = (damage?: BuildType, windowSeconds = 10): MeasureSpec => ({ kind: 'fight', windowSeconds, ...(damage ? { damage } : {}) });

const problem = (o: Partial<OptimiseRequest>, data: Dataset = ds): Problem => {
  const p = buildProblem(data, req(o));
  if ('status' in p) throw new Error(p.reason);
  return p;
};

/** A small problem with a mix of gun and spirit candidates (Tesla, Toxic Bullets, Spirit Burn, Mystic Reverb, Alchemical Fire, …). */
const MIX = ['upgrade_chain_lightning', 'upgrade_toxic_bullets', 'upgrade_spirit_burn', 'upgrade_mystic_reverb', 'upgrade_thermal_detonator', 'upgrade_tech_damage_pulse', 'upgrade_high_velocity_mag', 'upgrade_boundless_spirit', 'upgrade_ability_power_shard'];
const smallProblem = (r: () => number, damage: BuildType): Problem => {
  const heroes = ['hero_inferno', 'hero_haze', 'hero_atlas', 'hero_gigawatt'];
  const souls = 3000 + Math.floor(r() * 9000);
  const p = problem({ heroKey: heroes[Math.floor(r() * heroes.length)]!, souls, measure: fight(damage), minGreen: Math.floor(r() * 2) });
  const pool = p.candidates.filter((c) => c.cost <= souls);
  const greens = pool.filter((c) => c.slot === 'vitality');
  const picked = new Set<string>();
  const mix = pool.filter((c) => MIX.includes(c.key));
  for (let i = 0; i < 3 && mix.length > 0; i++) picked.add(mix[Math.floor(r() * mix.length)]!.key);
  if (p.req.minGreen > 0 && greens.length > 0) picked.add(greens[Math.floor(r() * greens.length)]!.key);
  while (picked.size < Math.min(6, pool.length)) picked.add(pool[Math.floor(r() * pool.length)]!.key);
  return { ...p, candidates: p.candidates.filter((c) => picked.has(c.key)) };
};

describe('M43 bound: proven equals brute force, per build type', () => {
  for (const damage of ['gun', 'spirit'] as const) {
    it(`${damage}: phase 2 proves the brute-force optimum on 10 small problems`, { timeout: 60_000 }, () => {
      const r = rng(damage === 'gun' ? 4301 : 4302);
      for (let i = 0; i < 10; i++) {
        const p = smallProblem(r, damage);
        const truth = bruteForce(ds, p);
        const g = phase1(ds, p, { greedyOnly: true });
        if ('status' in g) throw new Error(g.reason);
        const res = phase2(ds, p, g.best, { deadlineMs: 60_000 });
        expect(res.proven).toBe(true);
        expect(res.best.value).toBeCloseTo(truth.value, 6);
        expect(isSearchFeasible(p, res.best.items, res.best.ehp)).toBe(true);
      }
    });
  }
});

describe('M43 bound: randomized property, per build type', () => {
  for (const damage of ['gun', 'spirit'] as const) {
    it(`${damage}: at least the brute-force optimum on random problems, settings and partial builds`, { timeout: 120_000 }, () => {
      const res = runBoundProperty(ds, { seed: damage === 'gun' ? 20261204 : 20261205, problems: 10, candidates: 7, partials: 8, soulsMin: 3000, soulsMax: 20000, measures: ['fight'], damage });
      expect(res.violations).toEqual([]);
      expect(res.problems).toBe(10);
      expect(res.byMeasure.fight ?? 0).toBeGreaterThan(40);
      expect(res.worstRatio).toBeGreaterThanOrEqual(1 - 1e-9);
    });
  }
  it('with Alchemical Fire and its zone toggle on (M42), both build types', { timeout: 120_000 }, () => {
    const conditions = { 'item.upgrade_thermal_detonator.flask_active': true };
    for (const damage of ['gun', 'spirit'] as const) {
      const res = runBoundProperty(ds, { seed: 20261206, problems: 5, candidates: 6, partials: 8, soulsMin: 4000, soulsMax: 20000, always: ['upgrade_thermal_detonator'], conditions, stays: [0, 1.5, 30], measures: ['fight'], damage });
      expect(res.violations).toEqual([]);
      expect(res.alwaysOwned).toBe(5);
    }
  });
});

describe('M43: any is today', () => {
  it("the bound with damage 'any' equals the bound with no damage, exactly", () => {
    const r = rng(4303);
    for (let i = 0; i < 4; i++) {
      const p = smallProblem(r, 'any');
      const plain: Problem = { ...p, req: { ...p.req, measure: fight() } };
      const a = prepareBound(ds, p);
      const b = prepareBound(ds, plain);
      for (const partial of [[], p.candidates.slice(0, 2).map((c) => c.key)]) {
        expect(boundWith(a, partial, compatible(p, partial))).toBe(boundWith(b, partial, compatible(plain, partial)));
      }
    }
  });
  it('the weighted bound is tighter than any: gun and spirit bounds are below the any bound', () => {
    const p = problem({ heroKey: 'hero_inferno', souls: 9000, measure: fight('any') });
    const anyB = boundWith(prepareBound(ds, p), [], compatible(p, []));
    for (const damage of ['gun', 'spirit'] as const) {
      const q: Problem = { ...p, req: { ...p.req, measure: fight(damage) } };
      expect(boundWith(prepareBound(ds, q), [], compatible(q, []))).toBeLessThan(anyB);
    }
  });
});

describe('M43: the gun bound gives spirit rows weight 0', () => {
  // Each item's only damage is a spirit row (Spirit Burn and Mystic Reverb: ability-triggered procs; Echo Shard: an extra cast),
  // and its stats (range, lifesteal, resists) add no damage. Owning it raises the any and spirit bounds by that row's bound and
  // leaves the gun bound exactly where it was: a forgotten weight would raise the gun bound too.
  const settings = { ...SETTINGS, conditions: { 'item.upgrade_ability_power_shard.used': true } };
  const at = (damage: BuildType, partial: string[]): number => {
    const p = problem({ heroKey: 'hero_inferno', souls: 9000, settings, measure: fight(damage) });
    const prep = prepareBound(ds, p);
    expect(prep.ok).toBe(true);
    return boundWith(prep, partial, []);
  };
  for (const X of ['upgrade_spirit_burn', 'upgrade_mystic_reverb', 'upgrade_ability_power_shard']) {
    it(X, () => {
      const row = at('any', [X]) - at('any', []);
      expect(row).toBeGreaterThan(100);
      expect(at('spirit', [X]) - at('spirit', [])).toBeCloseTo(row, 6);
      expect(at('gun', [X])).toBeCloseTo(at('gun', []), 9);
      expect(at('any', [X]) - at('gun', [X])).toBeGreaterThanOrEqual(row - 1e-6);
    });
  }
});

describe('optimise with a build type', () => {
  it('final tie-break: Haze at Lane with Gun shows the tier set with the most total damage among equal gun scores', { timeout: 30_000 }, () => {
    const r0 = req({ heroKey: 'hero_haze', souls: 3000, measure: fight('gun'), minGreen: 0, timeLimitMs: 10_000 });
    const res = optimise(ds, r0);
    if (res.status === 'infeasible') throw new Error(res.reason);
    const p = problem(r0);
    let maxTotal = -Infinity;
    let gunOfBest = NaN;
    for (const abilities of p.tierSets) {
      const f = fightDamage(ds, toInput(p, res.best.items, abilities), 10);
      if (Math.abs(f.gun - res.best.value) <= 1e-9 * Math.max(1, res.best.value) && f.total > maxTotal) maxTotal = f.total;
    }
    const own = fightDamage(ds, toInput(p, res.best.items, res.best.abilities), 10);
    gunOfBest = own.gun;
    expect(gunOfBest).toBeCloseTo(res.best.value, 9);
    expect(own.total).toBe(maxTotal);
    expect(res.best.fight!.total).toBe(maxTotal);
    expect(res.best.fight!.abilities).toBeGreaterThan(0); // the abilities now show, where the arbitrary tie had none
    expect(res.proven).toBe(true);
  });

  it('Spirit on a hero with no ability damage (Solomon): a legal build scored by items, no NaN', { timeout: 30_000 }, () => {
    const res = optimise(ds, req({ heroKey: 'hero_chessmaster', souls: 9000, measure: fight('spirit'), minGreen: 1, timeLimitMs: 4000 }));
    if (res.status === 'infeasible') throw new Error(res.reason);
    expect(Number.isNaN(res.best.value)).toBe(false);
    expect(res.best.value).toBeGreaterThanOrEqual(0);
    expect(res.best.fight).toBeDefined();
    expect(res.best.fight!.abilities).toBe(0);
    expect(res.best.value).toBeCloseTo(res.best.fight!.spirit, 6); // the final tie-break may move tiers within 1e-9
    const p = problem({ heroKey: 'hero_chessmaster', souls: 9000, measure: fight('spirit'), minGreen: 1 });
    expect(isSearchFeasible(p, res.best.items, res.best.ehp)).toBe(true);
  });

  it('best.fight carries the totals of the best build; the value is its own class', { timeout: 30_000 }, () => {
    for (const damage of ['gun', 'spirit', undefined] as const) {
      const r0 = req({ heroKey: 'hero_inferno', souls: 9000, measure: fight(damage), minGreen: 1, timeLimitMs: 3000 });
      const res = optimise(ds, r0);
      if (res.status === 'infeasible') throw new Error(res.reason);
      const p = problem(r0);
      const f = fightDamage(ds, toInput(p, res.best.items, res.best.abilities), 10);
      expect(res.best.fight).toEqual({ total: f.total, gun: f.gun, spirit: f.spirit, abilities: f.abilities });
      if (damage === undefined) expect(res.best.value).toBe(f.total);
      else expect(res.best.value).toBeCloseTo(damage === 'gun' ? f.gun : f.spirit, 6);
      expect(f.gun + f.spirit).toBeCloseTo(f.total, 6);
      for (const alt of res.alternatives) expect(alt.fight).toBeDefined();
    }
    const weapon = optimise(ds, req({ heroKey: 'hero_inferno', souls: 9000, measure: { kind: 'weapon' }, timeLimitMs: 2000 }));
    if (weapon.status === 'infeasible') throw new Error(weapon.reason);
    expect(weapon.best.fight).toBeUndefined();
  });

  it('a Lane problem is proven for gun and for spirit', { timeout: 30_000 }, () => {
    for (const damage of ['gun', 'spirit'] as const) {
      const res = optimise(ds, req({ heroKey: 'hero_inferno', souls: 3000, measure: fight(damage), minGreen: 1, timeLimitMs: 10_000 }));
      if (res.status === 'infeasible') throw new Error(res.reason);
      expect(res.proven).toBe(true);
    }
  });

  it('always-on only + spirit: both apply, and proven equals brute force', { timeout: 60_000 }, () => {
    const keys = ['upgrade_thermal_detonator', 'upgrade_spirit_burn', 'upgrade_chain_lightning', 'upgrade_high_velocity_mag', 'upgrade_tech_damage_pulse', 'upgrade_boundless_spirit'];
    const view = scoringView(ds, req({ alwaysOnOnly: true, heroKey: 'hero_inferno', souls: 9000, measure: fight('spirit') }));
    const p0 = buildProblem(view.dataset, view.req);
    if ('status' in p0) throw new Error(p0.reason);
    const p: Problem = { ...p0, candidates: p0.candidates.filter((c) => keys.includes(c.key)) };
    expect(p.candidates.length).toBeGreaterThanOrEqual(4);
    const truth = bruteForce(view.dataset, p);
    const res = phase2(view.dataset, p, { items: [], abilities: NONE, value: -1, ehp: 0 }, { deadlineMs: 60_000 });
    expect(res.proven).toBe(true);
    expect(res.best.value).toBeCloseTo(truth.value, 6);
    // the score is the spirit class under the view (every condition off)
    const input = toInput(p, res.best.items, res.best.abilities);
    expect(res.best.value).toBe(measure(view.dataset, input, fight('spirit')));
    expect(res.best.value).toBe(fightDamage(view.dataset, input, 10).spirit);
    const full = optimise(ds, req({ alwaysOnOnly: true, heroKey: 'hero_inferno', souls: 9000, measure: fight('spirit'), timeLimitMs: 3000 }));
    if (full.status === 'infeasible') throw new Error(full.reason);
    expect(full.conditionsRelied).toEqual([]);
    expect(full.best.value).toBeCloseTo(full.best.fight!.spirit, 6);
  });
});
