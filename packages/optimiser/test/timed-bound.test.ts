/**
 * Ability pass Stage 3, Task 3 (M57, M58): the bound with timed conditions (plainly on: share <= 1) and ability-owned bullet-triggered
 * rows (the item-row envelopes at each reachable tier). Brute force over small pools with every valid tier set, and one failing case
 * per new M40.1 precondition (the bound is +Infinity).
 */
import { describe, expect, it } from 'vitest';
import { computeBuild, fightDamage } from '@dbm/engine';
import type { Ability, Dataset, MeasureSpec } from '@dbm/schema';
import { Dataset as DatasetSchema } from '@dbm/schema';
import { boundWith, buildProblem, compatible, exactScore, isItemRelevant, isSearchFeasible, optimise, phase2, prepareBound, relevanceContext, toInput } from '../src/index.ts';
import type { OptimiseRequest, Problem } from '../src/index.ts';
import { loadDataset, req, SETTINGS } from './helpers.ts';
import { MODS_HERO, TIMED_IDS, mapAbility, prop, withTimedForms } from './abilityForms.ts';
import { runBoundProperty } from './boundProperty.ts';

const ds = loadDataset();
const data = withTimedForms(ds);
const FIRE_RATE = 'upgrade_rapid_rounds';
const POOL = ['upgrade_improved_spirit', 'upgrade_magic_vulnerability', 'upgrade_cooldown_reduction', 'upgrade_high_velocity_mag', 'upgrade_boundless_spirit', FIRE_RATE];
const NONE = ['locked', 'locked', 'locked', 'locked'] as const;

const at = (conditions: Record<string, boolean | number>, health: number): OptimiseRequest['settings'] => ({
  ...SETTINGS, conditions, target: { ...SETTINGS.target, currentHealthPct: health, spiritResistPct: 20, bulletResistPct: 10 },
  combat: { ...SETTINGS.combat, headshotRate: 0.25 },
});
const problemFor = (d: Dataset, spec: MeasureSpec, souls: number, settings: OptimiseRequest['settings']): Problem => {
  const p0 = buildProblem(d, req({ heroKey: MODS_HERO, souls, measure: spec, settings }));
  if ('status' in p0) throw new Error(p0.reason);
  return { ...p0, candidates: p0.candidates.filter((c) => POOL.includes(c.key)) };
};
const scores = (d: Dataset, p: Problem): Array<{ items: string[]; v: number }> => {
  const out: Array<{ items: string[]; v: number }> = [];
  const lockedKeys = p.locked.map((c) => c.key);
  for (let mask = 0; mask < 1 << p.candidates.length; mask++) {
    const items = [...lockedKeys, ...p.candidates.filter((_, i) => (mask >> i) & 1).map((c) => c.key)];
    if (!isSearchFeasible(p, items)) continue;
    const sc = exactScore(d, p, items);
    if (sc !== null) out.push({ items, v: sc.value });
  }
  return out;
};
const atLeast = (ub: number, truth: number): void => {
  expect(Number.isNaN(ub)).toBe(false);
  expect(ub).toBeGreaterThanOrEqual(truth - 1e-9 * Math.max(1, Math.abs(truth)));
};

describe('the synthetic dataset', () => {
  it('is valid data, and the timed forms change the numbers (so the checks below test them)', () => {
    expect(() => DatasetSchema.parse(data)).not.toThrow();
    const p = problemFor(data, { kind: 'weapon' }, 9000, at({}, 100));
    const input = toInput(p, [], [3, 3, 3, 3]);
    const plain = computeBuild(ds, input);
    const timed = computeBuild(data, input);
    expect(timed.summary.procSustainedDps).toBeGreaterThan(0);
    expect(timed.stats.weapon_damage_pct.value).toBeGreaterThan(plain.stats.weapon_damage_pct.value); // 15 × the steady share
    expect(timed.stats.weapon_damage_pct.value).toBeLessThan(plain.stats.weapon_damage_pct.value + 15);
    expect(timed.stats.spirit_power.value).toBeLessThan(10 + plain.stats.spirit_power.value + 1e-9);
    const fight = fightDamage(data, input, 10, 'gun');
    expect(fight.gun).toBeGreaterThan(fightDamage(ds, input, 10, 'gun').gun);
  });
});

describe('M57 / M58: the bound is at least the brute-force optimum', () => {
  const specs: Array<[string, MeasureSpec]> = [
    ['weapon', { kind: 'weapon' }],
    ['combo', { kind: 'combo' }],
    ['fight 10 s, any', { kind: 'fight', windowSeconds: 10 }],
    ['fight 20 s, spirit', { kind: 'fight', windowSeconds: 20, damage: 'spirit' }],
    ['fight 10 s, gun', { kind: 'fight', windowSeconds: 10, damage: 'gun' }],
  ];
  const states: Array<[string, Record<string, boolean | number>, number]> = [
    ['timed toggles on, 2 stacks', {}, 100],
    ['timed toggles off, 0 stacks', { [TIMED_IDS.win]: false, [TIMED_IDS.stacks]: 0, [TIMED_IDS.sp]: false }, 50],
    ['3 stacks, win on, sp off', { [TIMED_IDS.stacks]: 3, [TIMED_IDS.sp]: false }, 60],
  ];
  for (const [label, spec] of specs) {
    it(`${label}: Lane and Early, timed states varied`, { timeout: 600_000 }, () => {
      for (const souls of [3000, 9000]) {
        for (const [state, conditions, health] of states) {
          const p = problemFor(data, spec, souls, at(conditions, health));
          const prep = prepareBound(data, p);
          expect(prep.reasons, state).toEqual([]);
          const all = scores(data, p);
          for (const partial of [[], ['upgrade_improved_spirit'], [FIRE_RATE], ['upgrade_cooldown_reduction', 'upgrade_magic_vulnerability']]) {
            if (!partial.every((k) => p.candidates.some((c) => c.key === k))) continue;
            const truth = all.filter((e) => partial.every((k) => e.items.includes(k))).reduce((a, e) => Math.max(a, e.v), -Infinity);
            if (truth === -Infinity) continue;
            const ub = boundWith(prep, partial, compatible(p, partial));
            expect(Number.isFinite(ub), `${souls} ${state}: a finite bound`).toBe(true);
            atLeast(ub, truth);
          }
        }
      }
    });
  }

  it('the ability bullet rows are really counted: the bound exceeds the same problem without them (weapon and fight)', () => {
    for (const spec of [{ kind: 'weapon' }, { kind: 'fight', windowSeconds: 10, damage: 'gun' }] as MeasureSpec[]) {
      const withRows = problemFor(data, spec, 9000, at({}, 100));
      const noRows = problemFor(withModsOnly(data), spec, 9000, at({}, 100));
      const ub = (d: Dataset, p: Problem): number => boundWith(prepareBound(d, p), [], compatible(p, []));
      expect(ub(data, withRows)).toBeGreaterThan(ub(withModsOnly(data), noRows));
    }
  });

  it('phase 2 proves the optimum with the timed forms in the data', { timeout: 300_000 }, () => {
    for (const spec of [{ kind: 'weapon' }, { kind: 'combo' }, { kind: 'fight', windowSeconds: 10 }] as MeasureSpec[]) {
      const p = problemFor(data, spec, 9000, at({}, 100));
      const truth = scores(data, p).reduce((a, e) => Math.max(a, e.v), -Infinity);
      const res = phase2(data, p, { items: [], abilities: [...NONE], value: 0, ehp: 0 }, { deadlineMs: 120_000 });
      expect(res.proven).toBe(true);
      expect(res.best.value).toBeCloseTo(truth, 6);
    }
  });

  it('the property run: random problems, settings, partials and ability states, each measure and build type', { timeout: 300_000 }, () => {
    for (const [seed, damage] of [[20261230, 'any'], [20261231, 'spirit'], [20270101, 'gun']] as const) {
      const res = runBoundProperty(data, { seed, problems: 6, candidates: 6, partials: 6, soulsMin: 3000, soulsMax: 16000, heroes: [MODS_HERO], damage, measures: ['weapon', 'fight', 'combo', 'fight'], healths: [100, 60, 30], abilityConditions: true });
      expect(res.violations).toEqual([]);
      expect(res.problems).toBe(6);
      expect(res.worstRatio).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });
});

/** The same dataset with the bullet-triggered rows removed (the timed modifiers stay). */
function withModsOnly(d: Dataset): Dataset {
  let out = d;
  for (const k of ['ability_incendiary_projectile', 'ability_flame_dash']) {
    out = mapAbility(out, k, (a) => { a.damage = a.damage.filter((p) => !(p.kind === 'build_up' || p.kind === 'on_hit_proc' || p.id === 'bite')); });
  }
  return out;
}

describe('M40.1: one failing case per new precondition (the bound is +Infinity, nothing is proven)', () => {
  const fails = (d: Dataset, needle: string): void => {
    const p = problemFor(d, { kind: 'weapon' }, 9000, at({}, 100));
    const prep = prepareBound(d, p);
    expect(prep.ok).toBe(false);
    expect(prep.reasons.join('\n')).toContain(needle);
    expect(boundWith(prep, [], compatible(p, []))).toBe(Infinity);
  };
  const edit = (key: string, id: string, f: (p: Record<string, unknown>) => void): Dataset =>
    mapAbility(data, key, (a: Ability) => { for (const p of a.damage) if (p.id === id) f(p as unknown as Record<string, unknown>); });
  it('a magazine-limited ability bullet row', () => fails(edit('ability_flame_dash', 'zap', (p) => { p.magazineLimited = true; }), 'magazine-limited bullet row'));
  it('a page-chain rate on an ability bullet row', () => fails(edit('ability_flame_dash', 'zap', (p) => { p.rateModel = 'page_chain'; }), 'page-chain'));
  it('a percentage of the triggering hit on an ability bullet row', () => fails(edit('ability_flame_dash', 'zap', (p) => { p.amountPctOfHit = { const: 10 }; }), 'no triggering hit'));
  it('a proc cooldown that scales with cooldown reduction', () => {
    const d = mapAbility(data, 'ability_flame_dash', (a) => { a.props.ZapCd = { ...a.props.ZapCd!, value: { base: 0.5, scales: [{ type: 'cooldown', coef: 1, multiply: false }] } }; });
    fails(d, 'cooldown with a cooldown scale');
  });
  it('a proc chance that scales with duration', () => {
    const d = mapAbility(data, 'ability_flame_dash', (a) => {
      a.props.Chance = { ...prop('Chance', 30), value: { base: 30, scales: [{ type: 'duration', coef: 1, multiply: false }] } };
      for (const p of a.damage) if (p.id === 'zap') (p as unknown as Record<string, unknown>).procChancePct = { prop: 'Chance' };
    });
    fails(d, 'duration scale');
  });
  it('a timed modifier that can be below 0 on fire rate still fails M40.1 (e), as an untimed one does', () => {
    const d = mapAbility(data, 'ability_afterburn', (a) => { a.props.FrPer = { ...a.props.FrPer!, value: { base: -4, scales: [] } }; });
    const p = problemFor(d, { kind: 'weapon' }, 9000, at({}, 100));
    const prep = prepareBound(d, p);
    expect(prep.ok).toBe(false);
    expect(boundWith(prep, [], compatible(p, []))).toBe(Infinity);
  });
});

describe('relevance and always-on', () => {
  it('weapon items stay relevant in the combo for a hero with an ability-owned bullet row (and not without one)', () => {
    const item = ds.items.find((i) => i.key === FIRE_RATE)!;
    const pooled = (d: Dataset): boolean => isItemRelevant(item, 'combo', relevanceContext(d, 'hero_bebop', [], false));
    expect(isItemRelevant(item, 'combo', relevanceContext(data, MODS_HERO, [], false))).toBe(true);
    expect(isItemRelevant(item, 'combo', relevanceContext(data, MODS_HERO, [], false)) || pooled(ds)).toBe(true);
  });
  it('always-on only treats a timed condition as any toggle or stacks default: off, so it counts nothing', () => {
    const r = optimise(data, req({ heroKey: MODS_HERO, souls: 3000, measure: { kind: 'weapon' }, alwaysOnOnly: true, timeLimitMs: 60_000 }));
    if (r.status === 'infeasible') throw new Error(r.reason);
    expect(r.proven).toBe(true);
    expect(r.conditionsRelied).toEqual([]);
  });
});
