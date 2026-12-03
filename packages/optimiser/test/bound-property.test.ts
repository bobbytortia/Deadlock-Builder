import { describe, expect, it } from 'vitest';
import { dpRoom, lpRoom } from '../src/index.ts';
import type { Room } from '../src/index.ts';
import { loadDataset } from './helpers.ts';
import { rng, runBoundProperty } from './boundProperty.ts';
import { CHARGES_HERO, FORMS_HERO, MODS_HERO, SCALES_HERO, withAbilityForms, withAbilityModifiers, withChargedForms, withWeaponScales } from './abilityForms.ts';

const ds = loadDataset();

describe('M40.3 exact knapsack (dpRoom)', () => {
  it('equals the brute-force integer maximum under souls, slots and the green quota, and never exceeds the LP', () => {
    const r = rng(77);
    const COSTS = [800, 1600, 3200, 6400];
    for (let t = 0; t < 400; t++) {
      const n = 3 + Math.floor(r() * 9);
      const items = Array.from({ length: n }, (_, i) => ({ key: `i${i}`, c: COSTS[Math.floor(r() * 4)]!, v: r() < 0.25 ? 0 : r() < 0.1 ? -r() : r() * 100, green: r() < 0.4 }));
      const B = 800 * Math.floor(r() * 16);
      const K = Math.floor(r() * 7);
      const need = Math.floor(r() * 3);
      const greenSet = new Set(items.filter((x) => x.green).map((x) => x.key));
      const greens = items.filter((x) => x.green).map((x) => ({ key: x.key, v: 0, c: x.c })).sort((a, b) => a.c - b.c);
      const greenCost = need > greens.length ? Infinity : greens.slice(0, need).reduce((a, e) => a + e.c, 0);
      const room: Room = { B, K, need, greenCost, green: (k) => greenSet.has(k), greens };
      let truth = -Infinity;
      for (let mask = 0; mask < 1 << n; mask++) {
        const pick = items.filter((_, i) => (mask >> i) & 1);
        if (pick.length > K || pick.reduce((a, x) => a + x.c, 0) > B || pick.filter((x) => x.green).length < need) continue;
        truth = Math.max(truth, pick.reduce((a, x) => a + Math.max(0, x.v), 0));
      }
      const entries = items.map((x) => ({ key: x.key, v: x.v, c: x.c }));
      const dp = dpRoom(entries, room);
      if (truth === -Infinity) { expect(dp).toBe(-Infinity); continue; }
      expect(dp).toBeCloseTo(truth, 9);
      const pos = entries.filter((e) => e.v > 0);
      const lp = lpRoom([...pos].sort((a, b) => b.v / b.c - a.v / a.c), [...pos].sort((a, b) => b.v - a.v), () => true, room);
      expect(dp).toBeLessThanOrEqual(lp + 1e-9);
    }
  });
});

describe('M40 bound: randomized property (gate finding I4, small seeded version)', () => {
  // One seeded run: splitting it would change the random stream and so the problems checked. It takes ~7 s alone but 32 s in a
  // full parallel run (`pnpm -r test`), past the 30 s default, so it gets the same 120 s allowance as the M42 case below.
  it('is at least the brute-force optimum on random problems, settings and partial builds', { timeout: 120_000 }, () => {
    // the large run is scripts/bound-property.ts; this keeps a fast, deterministic slice of it in the suite
    const res = runBoundProperty(ds, { seed: 20261201, problems: 16, candidates: 7, partials: 8, soulsMin: 3000, soulsMax: 20000 });
    expect(res.violations).toEqual([]);
    expect(res.problems).toBe(16);
    expect(res.partials).toBeGreaterThan(60);
    for (const m of ['weapon', 'combo', 'fight']) expect(res.byMeasure[m] ?? 0).toBeGreaterThan(5);
    expect(res.resist100).toBeGreaterThan(0); // a 100% target resist (C1)
    expect(res.negativeResist).toBeGreaterThan(0);
    expect(res.tangentChecks).toBeGreaterThan(5);
    expect(res.worstRatio).toBeGreaterThanOrEqual(1 - 1e-9);
  });
});

describe('M42: the bound with ground effects (Alchemical Fire in every problem, the flask toggle on)', () => {
  it('is at least the brute-force optimum at 1.5 s in the flask, and at other stays', { timeout: 120_000 }, () => {
    const AF = 'upgrade_thermal_detonator';
    const conditions = { 'item.upgrade_thermal_detonator.flask_active': true };
    for (const [seed, stays] of [[20261202, [1.5]], [20261203, [0, 0.5, 3, 30]]] as const) {
      const res = runBoundProperty(ds, { seed, problems: 6, candidates: 6, partials: 8, soulsMin: 4000, soulsMax: 20000, always: [AF], conditions, stays: [...stays], measures: ['fight', 'fight', 'combo', 'weapon'] });
      expect(res.violations).toEqual([]);
      expect(res.problems).toBe(6);
      expect(res.alwaysOwned).toBe(6);
      expect(res.byMeasure.fight ?? 0).toBeGreaterThan(8);
      expect(res.worstRatio).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });
});

describe('Ability pass: the bound with the curated ability rows (channels, zones, toggles)', () => {
  it('is at least the brute-force optimum for heroes with curated abilities, each build type', { timeout: 180_000 }, () => {
    const heroes = ['hero_gigawatt', 'hero_ghost', 'hero_dynamo', 'hero_bebop', 'hero_forge', 'hero_unicorn', 'hero_baba', 'hero_frank'];
    const conditions = { 'ability.ability_frank_revive.just_revived': true };
    for (const [seed, damage] of [[20261204, 'any'], [20261205, 'gun'], [20261206, 'spirit']] as const) {
      const res = runBoundProperty(ds, { seed, problems: 4, candidates: 6, partials: 6, soulsMin: 3000, soulsMax: 12000, heroes, conditions, damage, measures: ['fight'] });
      expect(res.violations).toEqual([]);
      expect(res.problems).toBe(4);
      expect(res.byMeasure.fight ?? 0).toBeGreaterThan(8);
      expect(res.worstRatio).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });
});

describe('M49: the bound with channel weapon locks (cooldown reduction adds casts and so locks more)', () => {
  it('is at least the brute-force optimum for channel heroes with cooldown and duration items owned, each build type', { timeout: 180_000 }, () => {
    const heroes = ['hero_bebop', 'hero_dynamo', 'hero_gigawatt', 'hero_krill', 'hero_yamato', 'hero_baba'];
    const always = ['upgrade_cooldown_reduction', 'upgrade_imbued_duration_extender'];
    for (const [seed, damage] of [[20261207, 'any'], [20261208, 'gun'], [20261209, 'spirit']] as const) {
      const res = runBoundProperty(ds, { seed, problems: 4, candidates: 6, partials: 6, soulsMin: 7000, soulsMax: 16000, heroes, always, damage, measures: ['fight'] });
      expect(res.violations).toEqual([]);
      expect(res.problems).toBe(4);
      expect(res.alwaysOwned).toBeGreaterThan(0);
      expect(res.worstRatio).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });
});

describe('M50–M52: the bound with products, percent bonuses, health scaling and percent-of-health hits', () => {
  it('is at least the brute-force optimum on random problems for a hero whose abilities use every new form', { timeout: 180_000 }, () => {
    // target health drawn from `healths` moves the context-gated bonus (≤ 50%), the health scaling (100% → 30%), the
    // current-health hit and the execute (≤ 25%); random souls and items move spirit power, cooldown and duration
    const data = withAbilityForms(ds);
    const healths = [100, 60, 45, 30, 25, 20, 10];
    for (const [seed, damage] of [[20261210, 'any'], [20261211, 'spirit']] as const) {
      const res = runBoundProperty(data, { seed, problems: 4, candidates: 6, partials: 6, soulsMin: 3000, soulsMax: 16000, heroes: [FORMS_HERO], damage, measures: ['fight', 'combo'], healths });
      expect(res.violations).toEqual([]);
      expect(res.problems).toBe(4);
      expect(res.worstRatio).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });
});

describe('M53: the bound with ability charges', () => {
  it('is at least the brute-force optimum for a synthetic hero with a charged instant, channel and zone, each build type', { timeout: 180_000 }, () => {
    // Extra Charge always in the pool (bonus charges); random souls and items move cooldown reduction, duration and spirit power
    const data = withChargedForms(ds);
    for (const [seed, damage] of [[20261212, 'any'], [20261213, 'spirit'], [20261214, 'gun']] as const) {
      const res = runBoundProperty(data, { seed, problems: 4, candidates: 6, partials: 6, soulsMin: 3000, soulsMax: 16000, heroes: [CHARGES_HERO], always: ['upgrade_extra_charge'], damage, measures: ['fight', 'fight', 'combo'] });
      expect(res.violations).toEqual([]);
      expect(res.problems).toBe(4);
      expect(res.alwaysOwned).toBeGreaterThan(0);
      expect(res.worstRatio).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });
  it('is at least the brute-force optimum for real charged heroes with Extra Charge and Rapid Recharge in the pool', { timeout: 180_000 }, () => {
    const heroes = ['hero_gigawatt', 'hero_forge', 'hero_unicorn', 'hero_inferno', 'hero_shiv', 'hero_punkgoat'];
    for (const [seed, damage] of [[20261215, 'any'], [20261216, 'spirit']] as const) {
      const res = runBoundProperty(ds, { seed, problems: 4, candidates: 6, partials: 6, soulsMin: 6000, soulsMax: 16000, heroes, always: ['upgrade_extra_charge', 'upgrade_rapid_recharge'], damage, measures: ['fight', 'combo'] });
      expect(res.violations).toEqual([]);
      expect(res.problems).toBe(4);
      expect(res.worstRatio).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });
});

describe('M54: the bound with weapon and melee scales on ability values', () => {
  // Titan Round (weapon %) and Melee Charge (melee %, heavy melee %) always in the pool; random souls and items move weapon %,
  // melee %, spirit power (heavy melee and bullet spirit scaling), cooldown and duration
  const always = ['upgrade_titan_round', 'upgrade_melee_charge'];
  it('is at least the brute-force optimum for a synthetic hero with every scale type, each build type', { timeout: 180_000 }, () => {
    const data = withWeaponScales(ds);
    for (const [seed, damage] of [[20261217, 'any'], [20261218, 'spirit'], [20261219, 'gun']] as const) {
      const res = runBoundProperty(data, { seed, problems: 4, candidates: 6, partials: 6, soulsMin: 3000, soulsMax: 16000, heroes: [SCALES_HERO], always, damage, measures: ['fight', 'fight', 'combo'] });
      expect(res.violations).toEqual([]);
      expect(res.problems).toBe(4);
      expect(res.alwaysOwned).toBeGreaterThan(0);
      expect(res.worstRatio).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });
  it('is at least the brute-force optimum for real heroes whose rows read these scales (Bebop, Rat King, Venator, Calico)', { timeout: 180_000 }, () => {
    const heroes = ['hero_bebop', 'hero_ratking', 'hero_priest', 'hero_nano'];
    for (const [seed, damage] of [[20261220, 'any'], [20261221, 'spirit']] as const) {
      const res = runBoundProperty(ds, { seed, problems: 4, candidates: 6, partials: 6, soulsMin: 4000, soulsMax: 16000, heroes, always, damage, measures: ['fight', 'combo'] });
      expect(res.violations).toEqual([]);
      expect(res.problems).toBe(4);
      expect(res.alwaysOwned).toBeGreaterThan(0);
      expect(res.worstRatio).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });
});

describe('M56: the bound with ability modifiers', () => {
  it('is at least the brute-force optimum on random problems for a hero whose abilities carry every kind of modifier, each measure and build type', { timeout: 300_000 }, () => {
    // random souls move the reachable tiers (Lane: tier 2 at most; Early: tier 3), random items spirit power, cooldown and fire rate;
    // the ability toggles and stack counts are drawn too (a separate random stream)
    const data = withAbilityModifiers(ds);
    for (const [seed, damage] of [[20261222, 'any'], [20261223, 'spirit'], [20261224, 'gun']] as const) {
      const res = runBoundProperty(data, { seed, problems: 4, candidates: 6, partials: 6, soulsMin: 3000, soulsMax: 16000, heroes: [MODS_HERO], damage, measures: ['weapon', 'fight', 'combo', 'fight'], healths: [100, 60, 50, 30], abilityConditions: true });
      expect(res.violations).toEqual([]);
      expect(res.problems).toBe(4);
      expect(res.worstRatio).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });
});
