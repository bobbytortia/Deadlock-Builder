/**
 * Ability pass Stage 3, Task 4 (M59, M60, M40.1): the bound with a build-up per-target cooldown, stacks per bullet hit and a
 * `cooldown`-scaled damage input (Card Trick's generation rate). Brute force over small pools with every valid tier set, the
 * bound-property run, and one failing case per M40.1 precondition (the bound is +Infinity).
 */
import { describe, expect, it } from 'vitest';
import { computeBuild } from '@dbm/engine';
import type { Ability, Dataset, MeasureSpec } from '@dbm/schema';
import { Dataset as DatasetSchema } from '@dbm/schema';
import { boundWith, buildProblem, compatible, exactScore, isSearchFeasible, optimise, phase2, prepareBound, scoringView, toInput } from '../src/index.ts';
import type { OptimiseRequest, Problem } from '../src/index.ts';
import { loadDataset, req, SETTINGS } from './helpers.ts';
import { AE9_IDS, MODS_HERO, mapAbility, prop, withAe9Forms } from './abilityForms.ts';
import { runBoundProperty } from './boundProperty.ts';

const ds = loadDataset();
const data = withAe9Forms(ds);
const FIRE_RATE = 'upgrade_rapid_rounds';
const CDR = 'upgrade_cooldown_reduction';
const POOL = ['upgrade_improved_spirit', 'upgrade_magic_vulnerability', CDR, 'upgrade_high_velocity_mag', 'upgrade_boundless_spirit', FIRE_RATE];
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
const rowOf = (d: Dataset, items: string[], tiers: [0 | 1 | 2 | 3, 0 | 1 | 2 | 3, 0 | 1 | 2 | 3, 0 | 1 | 2 | 3], id: string) => {
  const p = problemFor(d, { kind: 'weapon' }, 9000, at({}, 100));
  const r = computeBuild(d, toInput(p, items, tiers));
  return r.sources.find((s) => s.id === id)!;
};

describe('the synthetic dataset', () => {
  it('is valid data, and the three forms change the numbers (so the checks below test them)', () => {
    expect(() => DatasetSchema.parse(data)).not.toThrow();
    const p = problemFor(data, { kind: 'weapon' }, 9000, at({}, 100));
    const input = toInput(p, [], [3, 3, 3, 3]);
    expect(computeBuild(data, input).summary.procSustainedDps).toBeGreaterThan(computeBuild(ds, input).summary.procSustainedDps);
    // the per-target cooldown limits Flame Dash's meter: 12% per hit = 9 shots, but a 4 s cooldown (T3) caps the rate at 0.25 per second
    const meter = rowOf(data, [], [3, 3, 3, 3], 'ability_flame_dash.meter');
    expect(meter.shotsToTrigger).toBe(9);
    expect(meter.trace.some((t) => /Per-target cooldown 4 s/.test(t.label))).toBe(true);
    // its cooldown carries a cooldown scale: 40% cooldown reduction takes it to 2.4 s at T3
    const cut = computeBuild(data, toInput(p, [CDR], [3, 3, 3, 3]));
    expect(cut.stats.ability_cooldown_pct.value).toBeGreaterThan(0);
    expect(cut.sources.find((s) => s.id === 'ability_flame_dash.meter')!.trace.some((t) => /Per-target cooldown/.test(t.label) && !/ 4 s/.test(t.label))).toBe(true);
    // the Card-Trick-shaped per-hit % rises with cooldown reduction: 68 × 4 × 0.01 = 2.72% at 0%
    expect(rowOf(data, [], [0, 0, 0, 0], 'ability_afterburn.cards').shotsToTrigger).toBe(37);
    expect(cut.sources.find((s) => s.id === 'ability_afterburn.cards')!.shotsToTrigger).toBeLessThan(37);
  });
});

describe('M59 / M60 and the cooldown-scaled input: the bound is at least the brute-force optimum', () => {
  const specs: Array<[string, MeasureSpec]> = [
    ['weapon', { kind: 'weapon' }],
    ['combo', { kind: 'combo' }],
    ['fight 10 s, any', { kind: 'fight', windowSeconds: 10 }],
    ['fight 20 s, gun', { kind: 'fight', windowSeconds: 20, damage: 'gun' }],
    ['fight 4 s, any', { kind: 'fight', windowSeconds: 4 }],
  ];
  const states: Array<[string, Record<string, boolean | number>, number]> = [
    ['ramp left to the fight, default 0 elsewhere', {}, 100],
    ['4 stacks set', { [AE9_IDS.fix]: 4 }, 60],
  ];
  for (const [label, spec] of specs) {
    it(`${label}: Lane and Early, stack states varied`, { timeout: 600_000 }, () => {
      for (const souls of [3000, 9000]) {
        for (const [state, conditions, health] of states) {
          const p = problemFor(data, spec, souls, at(conditions, health));
          const prep = prepareBound(data, p);
          expect(prep.reasons, state).toEqual([]);
          const all = scores(data, p);
          for (const partial of [[], ['upgrade_improved_spirit'], [FIRE_RATE], [CDR, 'upgrade_magic_vulnerability'], [CDR, FIRE_RATE]]) {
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

  it('the forms are really counted: the bound exceeds the same problem without the build-ups (weapon and fight)', () => {
    const without = (d: Dataset): Dataset => {
      let out = d;
      for (const k of ['ability_flame_dash', 'ability_afterburn', 'ability_fire_bomb']) {
        out = mapAbility(out, k, (a) => { a.damage = a.damage.filter((p) => p.kind !== 'build_up' && !['bite', 'card', 'blast'].includes(p.id)); });
      }
      return out;
    };
    for (const spec of [{ kind: 'weapon' }, { kind: 'fight', windowSeconds: 10, damage: 'gun' }] as MeasureSpec[]) {
      const ub = (d: Dataset): number => { const p = problemFor(d, spec, 9000, at({}, 100)); return boundWith(prepareBound(d, p), [], compatible(p, [])); };
      expect(ub(data)).toBeGreaterThan(ub(without(data)));
    }
  });

  it('the cooldown binds in the weapon measure: shortening the per-target cooldown raises the bound (the cap is the term that matters)', () => {
    const slow = mapAbility(data, 'ability_flame_dash', (a) => { a.props.MeterCd = { ...a.props.MeterCd!, value: { base: 600, scales: [] } }; });
    const spec: MeasureSpec = { kind: 'weapon' };
    const ub = (d: Dataset): number => { const p = problemFor(d, spec, 9000, at({}, 100)); return boundWith(prepareBound(d, p), [], compatible(p, [])); };
    expect(ub(slow)).toBeLessThan(ub(data));
  });

  it('a per-hit ramp counts at min(cap, max) in the fight (the largest over the tiers a build can reach) and at its default elsewhere', () => {
    const fight = prepareBound(data, problemFor(data, { kind: 'fight', windowSeconds: 10 }, 9000, at({}, 100)));
    expect(fight.conditions[AE9_IDS.fix]).toBe(50); // T2: cap 30 + 20, max 30 + 20
    const weapon = prepareBound(data, problemFor(data, { kind: 'weapon' }, 9000, at({}, 100)));
    expect(weapon.conditions[AE9_IDS.fix]).toBeUndefined(); // the default 0 stacks, as the engine
  });

  it('phase 2 proves the optimum with the AE9 forms in the data', { timeout: 300_000 }, () => {
    for (const spec of [{ kind: 'weapon' }, { kind: 'fight', windowSeconds: 10 }] as MeasureSpec[]) {
      const p = problemFor(data, spec, 9000, at({}, 100));
      const truth = scores(data, p).reduce((a, e) => Math.max(a, e.v), -Infinity);
      const res = phase2(data, p, { items: [], abilities: [...NONE], value: 0, ehp: 0 }, { deadlineMs: 120_000 });
      expect(res.proven).toBe(true);
      expect(res.best.value).toBeCloseTo(truth, 6);
    }
  });

  it('the property run: random problems, settings, partials and ability states, each measure and build type', { timeout: 300_000 }, () => {
    for (const [seed, damage] of [[20270201, 'any'], [20270202, 'spirit'], [20270203, 'gun']] as const) {
      const res = runBoundProperty(data, { seed, problems: 6, candidates: 6, partials: 6, soulsMin: 3000, soulsMax: 16000, heroes: [MODS_HERO], damage, measures: ['weapon', 'fight', 'combo', 'fight'], healths: [100, 60, 30], abilityConditions: true });
      expect(res.violations).toEqual([]);
      expect(res.problems).toBe(6);
      expect(res.worstRatio).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });
});

describe('M40.1: one failing case per new precondition (the bound is +Infinity, nothing is proven)', () => {
  const fails = (d: Dataset, needle: string): void => {
    const p = problemFor(d, { kind: 'weapon' }, 9000, at({}, 100));
    const prep = prepareBound(d, p);
    expect(prep.ok).toBe(false);
    expect(prep.reasons.join('\n')).toContain(needle);
    expect(boundWith(prep, [], compatible(p, []))).toBe(Infinity);
  };
  const withProp = (key: string, id: string, value: Ability['props'][string]['value']): Dataset =>
    mapAbility(data, key, (a) => { a.props[id] = { ...a.props[id]!, value }; });
  it('a damage input whose cooldown scale falls as cooldown reduction rises (coefficient above 0)', () => {
    fails(withProp('ability_afterburn', 'GenScale', { base: 68, scales: [{ type: 'cooldown', coef: 1, multiply: false }] }), 'a damage input falls as cooldown reduction grows');
  });
  it('a negated ref with a cooldown scale of -1 (the value falls as cooldown reduction rises)', () => {
    const d = mapAbility(data, 'ability_afterburn', (a) => {
      for (const p of a.damage) if (p.id === 'cards') (p as unknown as { perHitPct: unknown }).perHitPct = { product: [{ prop: 'GenScale', negate: true }, { prop: 'CardPer' }, { const: -0.01 }] };
    });
    fails(d, 'a damage input falls as cooldown reduction grows');
  });
  it('a cooldown-scaled input over a negative additive part (the multiplicative scale would move it the wrong way)', () => {
    fails(withProp('ability_afterburn', 'GenScale', { base: -68, scales: [{ type: 'cooldown', coef: -1, multiply: false }] }), 'negative');
  });
  it('a cooldown-scaled input with another negative coefficient (a spirit scale that falls)', () => {
    fails(withProp('ability_afterburn', 'GenScale', { base: 68, scales: [{ type: 'cooldown', coef: -1, multiply: false }, { type: 'spirit', coef: -0.1, multiply: false }] }), 'falls as spirit grows');
  });
  it('a build-up cooldown that grows with spirit power', () => {
    fails(withProp('ability_flame_dash', 'MeterCd', { base: 6, scales: [{ type: 'spirit', coef: 0.01, multiply: false }] }), 'cooldown grows with spirit power');
  });
  it('a build-up cooldown that grows with cooldown reduction, or scales with duration', () => {
    fails(withProp('ability_flame_dash', 'MeterCd', { base: 6, scales: [{ type: 'cooldown', coef: -1, multiply: false }] }), 'cooldown grows with cooldown reduction');
    fails(withProp('ability_fire_bomb', 'PlainCd', { base: 3, scales: [{ type: 'duration', coef: 1, multiply: false }] }), 'cooldown scales with duration');
  });
  it('a build-up cooldown on an item row (the item envelopes read none)', () => {
    const d: Dataset = { ...data, items: data.items.map((i) => (i.key === FIRE_RATE ? structuredClone(i) : i)) };
    const item = d.items.find((i) => i.key === FIRE_RATE)!;
    const base = { minTier: 0, citation: null, assumptions: [], approximate: false, falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true, condition: null, damageType: 'spirit' };
    item.damage = [
      { ...base, id: 'm', label: 'm', kind: 'build_up', trigger: 'bullet', perHitPct: { const: 20 }, onTrigger: 'b', cooldown: { const: 5 } },
      { ...base, id: 'b', label: 'b', kind: 'instant', amount: { const: 30 }, hits: { const: 1 } },
    ] as never;
    fails(d, 'a build-up cooldown on an item row');
  });
  it('a cooldown with a cooldown scale whose factor reaches 0 at the node ceiling fails per node (the existing cooldown rule, now reading a build-up cooldown)', () => {
    const d = withProp('ability_flame_dash', 'MeterCd', { base: 6, scales: [{ type: 'cooldown', coef: 50, multiply: false }] });
    const p = problemFor(d, { kind: 'weapon' }, 20000, at({}, 100));
    const prep = prepareBound(d, p);
    expect(prep.ok).toBe(true); // the data rule holds; the per-node check decides
    expect(boundWith(prep, [CDR], compatible(p, [CDR]))).toBe(Infinity);
  });
  it('the Dataset check keeps a hit-rate stat off a per-hit ramp: the data and the bound agree (a fire rate modifier behind the ramp is rejected as data)', () => {
    const d = mapAbility(data, 'ability_incendiary_projectile', (a) => {
      a.modifiers = [...a.modifiers, { id: 'bad', stat: 'fire_rate_pct', target: 'self', value: { const: 3 }, scope: 'all', condition: AE9_IDS.fix, minTier: 0, citation: null, assumptions: [], approximate: false } as never];
    });
    expect(DatasetSchema.safeParse(d).success).toBe(false);
  });
});

describe('always-on', () => {
  it('a per-hit ramp has no build-independent average outside a fight: it keeps the off default (0 stacks), and in a fight the engine averages it', () => {
    const r = optimise(data, req({ heroKey: MODS_HERO, souls: 3000, measure: { kind: 'weapon' }, alwaysOnOnly: true, timeLimitMs: 60_000 }));
    if (r.status === 'infeasible') throw new Error(r.reason);
    expect(r.proven).toBe(true);
    const view = scoringView(data, req({ heroKey: MODS_HERO, souls: 3000, measure: { kind: 'weapon' }, alwaysOnOnly: true }));
    const def = view.dataset.abilities.find((a) => a.key === 'ability_incendiary_projectile')!.conditions.find((c) => c.id === AE9_IDS.fix)!;
    expect(def.kind === 'stacks' && def.default).toBe(0);
    const f = optimise(data, req({ heroKey: MODS_HERO, souls: 3000, measure: { kind: 'fight', windowSeconds: 10 }, alwaysOnOnly: true, timeLimitMs: 60_000 }));
    if (f.status === 'infeasible') throw new Error(f.reason);
    expect(f.proven).toBe(true);
  });
});
