import { describe, expect, it } from 'vitest';
import { effectiveHp } from '@dbm/engine';
import type { Dataset, MeasureSpec } from '@dbm/schema';
import { boundWith, bruteForce, bestTiers, buildProblem, compatible, conditionsRelied, gap, hasZone, isSearchFeasible, lpKnapsack, optimise, phase1, phase2, prepareBound, tangentBound, toInput, upperBound, weaponRows } from '../src/index.ts';
import type { OptimiseRequest, Problem, Scored } from '../src/index.ts';
import { loadDataset, req, SETTINGS } from './helpers.ts';

const ds = loadDataset();

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const problem = (o: Partial<OptimiseRequest>, data: Dataset = ds): Problem => {
  const p = buildProblem(data, req(o));
  if ('status' in p) throw new Error(p.reason);
  return p;
};

const MEASURES: MeasureSpec[] = [{ kind: 'weapon' }, { kind: 'combo' }, { kind: 'fight', windowSeconds: 10 }];
const PENALTY = 'upgrade_glitch'; // Cursed Relic: −25% outgoing damage while the curse toggle is on
const AMP = 'upgrade_escalating_exposure';
const CONDITIONAL = 'upgrade_close_quarter_combat'; // context: target within range
const PROC = 'upgrade_chain_lightning'; // Tesla Bullets (M23 page-chain rate)
const WEAPON_THRESHOLD = 4800; // M11: weapon investment jumps from +18% to +46%

/** Exact value of every feasible item set of a small problem (the brute-force semantics: exhaustive tiers, then minEhp). */
function allScores(p: Problem): Map<string, number> {
  const out = new Map<string, number>();
  const n = p.candidates.length;
  const lockedKeys = p.locked.map((c) => c.key);
  for (let mask = 0; mask < 1 << n; mask++) {
    const items = [...lockedKeys, ...p.candidates.filter((_, i) => (mask >> i) & 1).map((c) => c.key)];
    if (!isSearchFeasible(p, items)) continue;
    const { abilities, value } = bestTiers(ds, p, items, 'exhaustive');
    const ehp = effectiveHp(ds, toInput(p, items, abilities), p.req.bulletShare).ehp;
    if (!isSearchFeasible(p, items, ehp)) continue;
    out.set([...items].sort().join(','), value);
  }
  return out;
}

describe('upperBound (M40)', () => {
  it('is at least the true optimum of every completion: 200 random partial builds, all three measures', () => {
    const r = rng(20261201);
    const heroes = ['hero_inferno', 'hero_haze', 'hero_atlas'];
    const weaponPool = ds.items.filter((i) => i.slot === 'weapon' && (i.cost === 1600 || i.cost === 3200)).map((i) => i.key);
    let checked = 0;
    const cover = { penalty: 0, amp: 0, cqNear: 0, cqFar: 0, proc: 0, threshold: 0, greensNeeded: 0 };
    const perMeasure = new Map<string, number>();
    let worst = Infinity;
    for (let round = 0; checked < 200 && round < 400; round++) {
      const spec = MEASURES[round % 3]!;
      const near = r() < 0.5;
      const cursed = r() < 0.5;
      const settings = {
        ...SETTINGS,
        conditions: (cursed ? { 'item.upgrade_glitch.cursed': true } : {}) as Record<string, boolean | number>,
        combat: { distanceMeters: near ? 0 : 20, headshotRate: r() < 0.5 ? 0 : 0.25, groundStaySeconds: 1.5 },
      };
      const souls = 4800 + Math.floor(r() * 4200); // ≤ 9000 (spec 5.3)
      const minGreen = Math.floor(r() * 3); // the green split (M40.3) only acts while greens are still needed
      const base = problem({ heroKey: heroes[Math.floor(r() * heroes.length)]!, souls, measure: spec, minGreen, settings });
      const want = new Set<string>();
      for (const k of [PENALTY, AMP, CONDITIONAL, PROC]) if (r() < 0.6 && base.byKey[k]) want.add(k);
      while (want.size < 4) want.add(weaponPool[Math.floor(r() * weaponPool.length)]!); // weapon spend that crosses 4,800
      const greens = base.candidates.filter((c) => c.slot === 'vitality' && c.cost <= 1600);
      for (let g = 0; g < minGreen + 1; g++) want.add(greens[Math.floor(r() * greens.length)]!.key);
      const pool = base.candidates.filter((c) => c.cost <= souls && !want.has(c.key));
      while (want.size < 7) want.add(pool[Math.floor(r() * pool.length)]!.key);
      const p: Problem = { ...base, candidates: base.candidates.filter((c) => want.has(c.key)) };
      const scores = allScores(p);
      const prep = prepareBound(ds, p);
      expect(prep.ok).toBe(true);
      for (let j = 0; j < 12 && checked < 200; j++) {
        const partial = p.candidates.filter(() => r() < 0.3).map((c) => c.key);
        let truth = -Infinity;
        let crosses = false;
        for (const [k, v] of scores) {
          const items = k === '' ? [] : k.split(',');
          if (!partial.every((x) => items.includes(x))) continue;
          if (v > truth) {
            truth = v;
            crosses = items.filter((x) => p.byKey[x]!.slot === 'weapon').reduce((a, x) => a + p.byKey[x]!.cost, 0) >= WEAPON_THRESHOLD;
          }
        }
        if (truth === -Infinity) continue; // no feasible completion
        const ub = boundWith(prep, partial, compatible(p, partial));
        expect(ub).toBeGreaterThanOrEqual(truth - 1e-9 * Math.max(1, truth));
        expect(upperBound(ds, p, partial)).toBe(ub);
        worst = Math.min(worst, (ub - truth) / Math.max(1, truth));
        checked++;
        perMeasure.set(spec.kind, (perMeasure.get(spec.kind) ?? 0) + 1);
        const owns = (k: string): boolean => p.candidates.some((c) => c.key === k);
        if (owns(PENALTY) && cursed) cover.penalty++;
        if (owns(AMP)) cover.amp++;
        if (owns(CONDITIONAL)) near ? cover.cqNear++ : cover.cqFar++;
        if (owns(PROC)) cover.proc++;
        if (crosses) cover.threshold++;
        if (partial.filter((k) => p.byKey[k]!.slot === 'vitality').length < p.req.minGreen) cover.greensNeeded++;
      }
    }
    expect(checked).toBe(200);
    for (const m of ['weapon', 'combo', 'fight']) expect(perMeasure.get(m) ?? 0).toBeGreaterThan(40);
    for (const v of Object.values(cover)) expect(v).toBeGreaterThan(5);
    expect(worst).toBeGreaterThanOrEqual(-1e-9);
  });

  it('the weapon tangent bound (M40.10) alone is at least the true optimum', () => {
    // boundWith keeps min(separable, tangent); this checks the tangent bound by itself, on the awkward weapons too
    const r = rng(404);
    const heroes = ['hero_atlas', 'hero_werewolf', 'hero_forge', 'hero_haze', 'hero_inferno']; // reload-single, spin-up, clip spirit scaling
    const procs = ['upgrade_chain_lightning', 'upgrade_toxic_bullets', 'upgrade_critshot', 'upgrade_ethereal_bullets', 'upgrade_weapon_backstabber', 'upgrade_aprounds', 'upgrade_siphon_bullets'];
    let checked = 0;
    for (let round = 0; checked < 60 && round < 200; round++) {
      const settings = {
        ...SETTINGS,
        combat: { distanceMeters: r() < 0.5 ? 0 : 25, headshotRate: r() < 0.5 ? 0 : 0.3, groundStaySeconds: 1.5 },
        target: { ...SETTINGS.target, bulletResistPct: r() < 0.3 ? -15 : 25, spiritResistPct: 10 },
      };
      const souls = 3000 + Math.floor(r() * 6000);
      const base = problem({ heroKey: heroes[Math.floor(r() * heroes.length)]!, souls, measure: { kind: 'weapon' }, settings });
      const want = new Set<string>();
      for (const k of procs) if (r() < 0.3 && base.byKey[k] && base.byKey[k]!.cost <= souls) want.add(k);
      const pool = base.candidates.filter((c) => c.cost <= souls);
      while (want.size < 6) want.add(pool[Math.floor(r() * pool.length)]!.key);
      const p: Problem = { ...base, candidates: base.candidates.filter((c) => want.has(c.key)) };
      const scores = allScores(p);
      const prep = prepareBound(ds, p);
      for (let j = 0; j < 4 && checked < 60; j++) {
        const partial = p.candidates.filter(() => r() < 0.3).map((c) => c.key);
        let truth = -Infinity;
        for (const [k, v] of scores) if (partial.every((x) => (k === '' ? [] : k.split(',')).includes(x)) && v > truth) truth = v;
        if (truth === -Infinity) continue;
        const B = souls - partial.reduce((a, k) => a + p.byKey[k]!.cost, 0);
        const K = p.slots - partial.length;
        const R = compatible(p, partial).filter((k) => p.byKey[k]!.cost <= B);
        const X = new Float64Array(prep.ingredients.length);
        for (const k of partial) for (const [i, v] of prep.vec.get(k) ?? []) X[i]! += v;
        prep.perIngr.forEach((g, i) => { X[i]! += lpKnapsack(g.byRatio, g.byValue, (k) => R.includes(k), B, K); });
        const rows = weaponRows(prep, X);
        expect(rows).not.toBeNull();
        expect(tangentBound(prep, rows!, partial, R, B, K)).toBeGreaterThanOrEqual(truth - 1e-9 * Math.max(1, truth));
        checked++;
      }
    }
    expect(checked).toBe(60);
  });

  it('rules out partial builds that cannot meet the green minimum or the slots', () => {
    const p = problem({ souls: 3000, minGreen: 2 });
    const prep = prepareBound(ds, p);
    const w800 = p.candidates.filter((c) => c.slot === 'weapon' && c.cost === 800).map((c) => c.key);
    // one weapon item leaves 2,200 for two greens (at least 1,600); two leave 1,400: no room for both greens
    expect(boundWith(prep, w800.slice(0, 1), compatible(p, w800.slice(0, 1)))).toBeGreaterThan(0);
    expect(boundWith(prep, w800.slice(0, 2), compatible(p, w800.slice(0, 2)))).toBe(-Infinity);
    // twelve slots: eleven owned items and two greens still needed
    const big = problem({ souls: 48000, minGreen: 2 });
    const eleven = big.candidates.filter((c) => c.slot !== 'vitality' && c.cost <= 1600).slice(0, 11).map((c) => c.key);
    expect(eleven.length).toBe(11);
    expect(boundWith(prepareBound(ds, big), eleven, compatible(big, eleven))).toBe(-Infinity);
  });

  it('gives no bound (and so no proof) when a data precondition fails', () => {
    // a damage prop that falls as spirit power grows breaks monotonicity (M40.1)
    const bad: Dataset = {
      ...ds,
      items: ds.items.map((i) => (i.key !== PROC ? i : { ...i, props: { ...i.props, DamagePerChain: { ...i.props.DamagePerChain!, value: { base: 50, scales: [{ type: 'spirit', coef: -0.5, multiply: false }] } } } })) as Dataset['items'],
    };
    const p = problem({ souls: 9000 }, bad);
    const prep = prepareBound(bad, p);
    expect(prep.ok).toBe(false);
    expect(prep.reasons.join(' ')).toContain('DamagePerChain');
    expect(upperBound(bad, p, [])).toBe(Infinity);
  });
});

describe('phase2', () => {
  const smallProblem = (r: () => number, spec: MeasureSpec): Problem => {
    const heroes = ['hero_inferno', 'hero_haze', 'hero_atlas'];
    const souls = 2000 + Math.floor(r() * 7000);
    const p = problem({ heroKey: heroes[Math.floor(r() * heroes.length)]!, souls, measure: spec, minGreen: Math.floor(r() * 2) });
    const pool = p.candidates.filter((c) => c.cost <= souls);
    const greens = pool.filter((c) => c.slot === 'vitality');
    const picked = new Set<string>();
    const n = 5 + Math.floor(r() * 2);
    if (p.req.minGreen > 0 && greens.length > 0) picked.add(greens[Math.floor(r() * greens.length)]!.key);
    while (picked.size < Math.min(n, pool.length)) picked.add(pool[Math.floor(r() * pool.length)]!.key);
    return { ...p, candidates: p.candidates.filter((c) => picked.has(c.key)) };
  };

  it('proves and equals bruteForce on 20 small problems', () => {
    const r = rng(7);
    for (let i = 0; i < 20; i++) {
      const p = smallProblem(r, MEASURES[i % 3]!);
      const truth = bruteForce(ds, p);
      const g = phase1(ds, p, { greedyOnly: true });
      if ('status' in g) throw new Error(g.reason);
      const res = phase2(ds, p, g.best, { deadlineMs: 60_000 });
      expect(res.proven).toBe(true);
      expect(res.bound).toBe(res.best.value);
      expect(res.best.value).toBeCloseTo(truth.value, 6);
      expect(isSearchFeasible(p, res.best.items, res.best.ehp)).toBe(true);
    }
  });

  it('minEhp: equals bruteForce under an effective-health floor', () => {
    const r = rng(29);
    let done = 0;
    for (let i = 0; i < 30 && done < 6; i++) {
      const p0 = smallProblem(r, MEASURES[i % 3]!);
      const free = bruteForce(ds, p0);
      // a floor just above the unconstrained best's EHP forces a different (or no) build
      const p: Problem = { ...p0, req: { ...p0.req, minEhp: free.ehp + 1 } };
      let truth: Scored;
      try { truth = bruteForce(ds, p); } catch { continue; }
      const poor: Scored = { items: p.locked.map((c) => c.key), abilities: ['locked', 'locked', 'locked', 'locked'], value: -1, ehp: 0 };
      const res = phase2(ds, p, poor, { deadlineMs: 60_000 });
      expect(res.proven).toBe(true);
      expect(res.best.value).toBeCloseTo(truth.value, 6);
      expect(res.best.ehp).toBeGreaterThanOrEqual(p.req.minEhp!);
      done++;
    }
    expect(done).toBeGreaterThanOrEqual(3);
  });

  it('finds the optimum from a poor incumbent', () => {
    const p = smallProblem(rng(11), { kind: 'combo' });
    const truth = bruteForce(ds, p);
    const poor: Scored = { items: p.locked.map((c) => c.key), abilities: ['locked', 'locked', 'locked', 'locked'], value: 0, ehp: 0 };
    const res = phase2(ds, p, poor, { deadlineMs: 60_000 });
    expect(res.proven).toBe(true);
    expect(res.best.value).toBeCloseTo(truth.value, 6);
  });

  it('an infeasible incumbent prunes nothing', () => {
    const p = smallProblem(rng(13), { kind: 'weapon' });
    const truth = bruteForce(ds, p);
    const fake: Scored = { items: [p.candidates[0]!.key, p.candidates[0]!.key], abilities: ['locked', 'locked', 'locked', 'locked'], value: 1e9, ehp: 0 };
    expect(isSearchFeasible(p, fake.items)).toBe(false);
    const res = phase2(ds, p, fake, { deadlineMs: 60_000 });
    expect(res.proven).toBe(true);
    expect(res.best.value).toBeCloseTo(truth.value, 6);
  });

  it('deadline: returns proven false with a finite gap when cut short', () => {
    const res = optimise(ds, req({ souls: 48600, measure: { kind: 'fight', windowSeconds: 10 }, minGreen: 3, timeLimitMs: 400 }));
    if (res.status === 'infeasible') throw new Error(res.reason);
    expect(res.status).toBe('partial');
    expect(res.proven).toBe(false);
    expect(res.gapPct).not.toBeNull();
    expect(Number.isFinite(res.gapPct!)).toBe(true);
    expect(res.gapPct!).toBeGreaterThanOrEqual(0);
    expect(res.elapsedMs).toBeLessThan(400 + 1000);
  });

  it('reports progress at least every ~250 ms during a proof, not only on a better build (UI review E2)', () => {
    const p = problem({ souls: 18000, measure: { kind: 'fight', windowSeconds: 10 }, minGreen: 3 });
    const p1 = phase1(ds, p, { greedyOnly: true });
    if ('status' in p1) throw new Error(p1.reason);
    // an injected clock that advances STEP ms per read, so the cadence is a property of the code, not of machine speed
    const STEP = 5;
    let clock = 0;
    const now = (): number => (clock += STEP);
    const ticks: Array<{ t: number; n: number }> = [];
    const res = phase2(ds, p, p1.best, { deadlineMs: 3000, now, onProgress: (n) => ticks.push({ t: clock, n }) });
    expect(res.proven).toBe(false);
    expect(ticks.length).toBeGreaterThanOrEqual(5);
    // a report is due once 200 ms have passed since the last; the clock moves only a few reads beyond that
    const gaps = ticks.map((x, i) => x.t - (i === 0 ? 0 : ticks[i - 1]!.t));
    expect(Math.max(...gaps)).toBeLessThan(250);
    // the periodic reports exist: several gaps are a full period, not improvement-driven early reports
    expect(gaps.filter((g) => g >= 200).length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < ticks.length; i++) expect(ticks[i]!.n).toBeGreaterThanOrEqual(ticks[i - 1]!.n);
    // optimise forwards them as phase 2
    const phases: number[] = [];
    optimise(ds, req({ souls: 18000, measure: { kind: 'fight', windowSeconds: 10 }, minGreen: 3, timeLimitMs: 1500 }), { onProgress: (_n, _b, ph) => phases.push(ph) });
    expect(phases.filter((x) => x === 2).length).toBeGreaterThanOrEqual(1); // forwarding only; the cadence is checked above
  });

  it('abort signal stops promptly (< 100 ms)', () => {
    const p = problem({ souls: 18000, measure: { kind: 'weapon' } });
    const p1 = phase1(ds, p, { greedyOnly: true });
    if ('status' in p1) throw new Error(p1.reason);
    // a signal that turns aborted 150 ms in, as a cancel message would
    const start = performance.now();
    const abortAt = start + 150;
    const signal = { get aborted() { return performance.now() >= abortAt; } } as AbortSignal;
    const res = phase2(ds, p, p1.best, { deadlineMs: 60_000, signal });
    const late = performance.now() - abortAt;
    expect(res.proven).toBe(false);
    expect(late).toBeLessThan(100);
    // optimise with a signal already aborted returns at once, not proven
    const ctl = new AbortController();
    ctl.abort();
    const t = performance.now();
    const o = optimise(ds, req({ souls: 18000 }), { signal: ctl.signal });
    expect(performance.now() - t).toBeLessThan(1000);
    if (o.status === 'infeasible') throw new Error(o.reason);
    expect(o.proven).toBe(false);
  });
});

describe('optimise', () => {
  it('proves a Lane problem and reports the best, alternatives and context', () => {
    const res = optimise(ds, req({ souls: 3000, measure: { kind: 'weapon' }, minGreen: 1, timeLimitMs: 20_000 }));
    if (res.status === 'infeasible') throw new Error(res.reason);
    expect(res.status).toBe('done');
    expect(res.proven).toBe(true);
    expect(res.gapPct).toBeNull();
    expect(res.best.items.length).toBeGreaterThan(0);
    for (const a of res.alternatives) expect(a.value).toBeLessThanOrEqual(res.best.value + 1e-9);
    expect(new Set(res.alternatives.map((a) => [...a.items].sort().join())).size).toBe(res.alternatives.length);
    expect(res.noGreenEhp).toBeGreaterThan(0);
    expect(res.evaluated).toBeGreaterThan(0);
  });

  it('stays within the time limit plus a small margin at Full souls (UI review E1)', () => {
    for (const limit of [300, 1000]) {
      for (const spec of MEASURES) {
        const t0 = performance.now();
        const res = optimise(ds, req({ heroKey: 'hero_haze', souls: 48600, measure: spec, minGreen: 3, timeLimitMs: limit }));
        const wall = performance.now() - t0;
        if (res.status === 'infeasible') throw new Error(res.reason);
        const allowed = limit + Math.max(0.1 * limit, 500);
        expect(wall).toBeLessThanOrEqual(allowed);
        expect(res.elapsedMs).toBeLessThanOrEqual(allowed);
        expect(res.proven).toBe(false);
      }
    }
  });

  it('propagates infeasible constraints', () => {
    const res = optimise(ds, req({ souls: 3000, minGreen: 4 }));
    expect(res.status).toBe('infeasible');
  });

  it('starts from an incumbent and keeps proving within the whole-call budget', () => {
    const first = optimise(ds, req({ souls: 3000, measure: { kind: 'combo' }, timeLimitMs: 20_000 }));
    if (first.status === 'infeasible') throw new Error(first.reason);
    const again = optimise(ds, req({ souls: 3000, measure: { kind: 'combo' }, timeLimitMs: 20_000 }), { incumbent: first.best });
    if (again.status === 'infeasible') throw new Error(again.reason);
    expect(again.best.value).toBeCloseTo(first.best.value, 9);
    expect(again.proven).toBe(first.proven);
  });

  it('lists a context condition the best build relies on', () => {
    const lock = CONDITIONAL;
    const res = optimise(ds, req({ souls: 9000, measure: { kind: 'weapon' }, locks: [lock], timeLimitMs: 2000 }));
    if (res.status === 'infeasible') throw new Error(res.reason);
    expect(res.conditionsRelied.some((l) => /assumes target within .* m \(your distance setting: 0 m\)/.test(l))).toBe(true);
    // a favourable state is listed (the curse penalty off); one whose flip would only raise the value (not parried) is not
    const p = problem({ souls: 9000, locks: [PENALTY] });
    const lines = conditionsRelied(ds, p, { items: [PENALTY], abilities: ['locked', 'locked', 'locked', 'locked'], value: 0, ehp: 0 });
    expect(lines.some((l) => l.includes('Cursed Relic') && l.endsWith(': off'))).toBe(true);
    expect(lines.some((l) => l.includes('parried'))).toBe(false);
  });

  it('hasZone reads zone on damage profiles and conditions', () => {
    expect(hasZone({ damage: [{ zone: true }], conditions: [] })).toBe(true);
    expect(hasZone({ damage: [{}], conditions: [{ zone: true }] })).toBe(true);
    expect(hasZone({ damage: [{ zone: false }], conditions: [{}] })).toBe(false);
  });

  it('mentions time in ground effects only when a zone effect is in the build', () => {
    const AF = 'upgrade_thermal_detonator'; // Alchemical Fire: zone DoT and zone condition
    const scored = (items: string[]) => ({ items, abilities: ['locked', 'locked', 'locked', 'locked'] as Scored['abilities'], value: 0, ehp: 0 });
    const line = (o: Partial<OptimiseRequest>, items: string[]) => conditionsRelied(ds, problem({ souls: 9000, locks: items, ...o }), scored(items)).filter((l) => /ground effects/.test(l));
    expect(line({}, [AF])).toEqual(['assumes 1.5 s in ground effects']);
    expect(line({ settings: { ...SETTINGS, combat: { ...SETTINGS.combat, groundStaySeconds: 3 } } }, [AF])).toEqual(['assumes 3 s in ground effects']);
    expect(line({}, [PENALTY])).toEqual([]);
  });

  it('an unmet EHP floor is reported in player words, naming the floor (final review 5)', () => {
    // live repro: Infernus Lane with min EHP 6000
    const res = optimise(ds, req({ souls: 3000, measure: { kind: 'fight', windowSeconds: 10 }, minGreen: 3, minEhp: 6000, timeLimitMs: 4000 }));
    expect(res.status).toBe('infeasible');
    if (res.status !== 'infeasible') return;
    expect(res.reason).toMatch(/^The search found no build /);
    expect(res.reason).toMatch(/minimum EHP of 6000/);
    expect(res.reason).toMatch(/highest it reached was \d+/);
    expect(res.reason).not.toMatch(/Phase 1|feasible/);
  });

  it('names the owning item, says on/off for a one-stack condition and describes a fight ramp (final review 6)', () => {
    const name = (k: string) => ds.items.find((i) => i.key === k)!.name;
    const scored = (items: string[]) => ({ items, abilities: ['locked', 'locked', 'locked', 'locked'] as Scored['abilities'], value: 0, ehp: 0 });
    const RAMP = 'upgrade_intensifying_clip'; // Intensifying Magazine: one-stack ramp condition with a stored ramp
    const weapon = conditionsRelied(ds, problem({ souls: 9000, measure: { kind: 'weapon' }, locks: [RAMP] }), scored([RAMP]));
    expect(weapon).toContain(`${name(RAMP)}: assumes Ramp (assumes full stacks): on`);
    expect(weapon.some((l) => /1 stack/.test(l))).toBe(false);
    const fight = conditionsRelied(ds, problem({ souls: 9000, measure: { kind: 'fight', windowSeconds: 10 }, locks: [RAMP] }), scored([RAMP]));
    expect(fight).toContain(`${name(RAMP)}: assumes Ramp: ramps up over the fight`);
    expect(fight.some((l) => /full stacks|1 stack/.test(l))).toBe(false);
    const ctx = conditionsRelied(ds, problem({ souls: 9000, measure: { kind: 'weapon' }, locks: [CONDITIONAL] }), scored([CONDITIONAL]));
    expect(ctx.some((l) => l.startsWith(`${name(CONDITIONAL)}: assumes target within `))).toBe(true);
  });

  it('gap rounds up to 0.1', () => {
    expect(gap(110.01, 100)).toBe(10.1);
    expect(gap(110, 100)).toBe(10);
    expect(gap(100, 100)).toBe(0);
    expect(gap(Infinity, 100)).toBe(Infinity);
  });
});
