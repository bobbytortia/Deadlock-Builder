/**
 * Task 4 gate findings (C1, I2, I3): regression tests for the M40 bound's soundness. Each case is one where a bound below the
 * true optimum (or a stale incumbent) would let phase 2 report a false "proven".
 */
import { describe, expect, it } from 'vitest';
import { effectiveHp, fightDamage } from '@dbm/engine';
import type { Dataset, MeasureSpec } from '@dbm/schema';
import { bestTiers, boundWith, buildProblem, compatible, isSearchFeasible, lpKnapsack, optimise, pageChainRateCeil, phase2, prepareBound, tangentBound, toInput, weaponRows } from '../src/index.ts';
import type { OptimiseRequest, Problem, Scored } from '../src/index.ts';
import { loadDataset, req, SETTINGS } from './helpers.ts';

const ds = loadDataset();
const NONE: Scored['abilities'] = ['locked', 'locked', 'locked', 'locked'];

const SHREDDER = 'upgrade_bullet_resist_shredder';
const HS_BOOSTER = 'upgrade_headshot_booster2';
const HV_MAG = 'upgrade_high_velocity_mag';
const CQC = 'upgrade_close_quarter_combat';
const TESLA = 'upgrade_chain_lightning';
const MYSTIC_VULN = 'upgrade_magic_vulnerability';
const TOXIC = 'upgrade_toxic_bullets';
const ECHO = 'upgrade_ability_power_shard';
const CDR = 'upgrade_cooldown_reduction';
const BOUNDLESS = 'upgrade_boundless_spirit';
const SPIRIT_ITEMS = ['upgrade_improved_spirit', 'upgrade_magic_carpet', 'upgrade_mystic_regeneration'];

function restricted(data: Dataset, o: Partial<OptimiseRequest>, keys: string[]): Problem {
  const p = buildProblem(data, req(o));
  if ('status' in p) throw new Error(p.reason);
  const cand = p.candidates.filter((c) => keys.includes(c.key));
  expect(cand.map((c) => c.key).sort()).toEqual([...keys].filter((k) => !p.locked.some((l) => l.key === k)).sort());
  return { ...p, candidates: cand };
}

/** Brute-force optimum over every feasible completion of `partial` (exhaustive tiers, then minEhp). */
function truthOver(data: Dataset, p: Problem, partial: string[]): number {
  let best = -Infinity;
  const n = p.candidates.length;
  const lockedKeys = p.locked.map((c) => c.key);
  for (let mask = 0; mask < 1 << n; mask++) {
    const items = [...lockedKeys, ...p.candidates.filter((_, i) => (mask >> i) & 1).map((c) => c.key)];
    if (!partial.every((k) => items.includes(k)) || !isSearchFeasible(p, items)) continue;
    const { abilities, value } = bestTiers(data, p, items, 'exhaustive');
    const ehp = effectiveHp(data, toInput(p, items, abilities), p.req.bulletShare).ehp;
    if (!isSearchFeasible(p, items, ehp)) continue;
    best = Math.max(best, value);
  }
  return best;
}

/** The tangent bound (M40.10) on its own for a node, with the node's ingredient ceilings as `boundWith` builds them. */
function tangentOnly(p: Problem, partial: string[], data: Dataset = ds): number {
  const prep = prepareBound(data, p);
  expect(prep.ok).toBe(true);
  const B = p.req.souls - partial.reduce((a, k) => a + p.byKey[k]!.cost, 0);
  const K = p.slots - partial.length;
  const R = compatible(p, partial).filter((k) => p.byKey[k]!.cost <= B);
  const X = new Float64Array(prep.ingredients.length);
  for (const k of partial) for (const [i, v] of prep.vec.get(k) ?? []) X[i]! += v;
  prep.perIngr.forEach((g, i) => { X[i]! += lpKnapsack(g.byRatio, g.byValue, (k) => R.includes(k), B, K); });
  const rows = weaponRows(prep, X);
  expect(rows).not.toBeNull();
  return tangentBound(prep, rows!, partial, R, B, K, X);
}

const atLeast = (ub: number, truth: number): void => {
  expect(Number.isNaN(ub)).toBe(false);
  expect(ub).toBeGreaterThanOrEqual(truth - 1e-9 * Math.max(1, Math.abs(truth)));
};

const mapItem = (data: Dataset, key: string, f: (i: Dataset['items'][number]) => Dataset['items'][number]): Dataset =>
  ({ ...data, items: data.items.map((i) => (i.key === key ? f(i) : i)) }) as Dataset;

describe('C1: target resist 100%', () => {
  const bullet100 = { ...SETTINGS, target: { ...SETTINGS.target, bulletResistPct: 100 } };

  it('bullet: the bound is at least the optimum when only a completion owns shred (the finding repro)', () => {
    const p = restricted(ds, { heroKey: 'hero_inferno', souls: 9000, measure: { kind: 'weapon' }, settings: bullet100 }, [SHREDDER, HS_BOOSTER, HV_MAG, CQC]);
    const truth = truthOver(ds, p, []);
    expect(truth).toBeGreaterThan(7); // 7.93 in the finding: the shredder lets bullets through
    atLeast(tangentOnly(p, []), truth);
    atLeast(boundWith(prepareBound(ds, p), [], compatible(p, [])), truth);
  });

  it('bullet: phase 2 from a zero-value incumbent is not falsely proven at 0', () => {
    const p = restricted(ds, { heroKey: 'hero_inferno', souls: 9000, measure: { kind: 'weapon' }, settings: bullet100 }, [SHREDDER, HV_MAG, CQC]);
    const truth = truthOver(ds, p, []);
    expect(truth).toBeGreaterThan(0);
    const inc: Scored = { items: [HV_MAG], abilities: NONE, value: 0, ehp: 0 };
    const res = phase2(ds, p, inc, { deadlineMs: 60_000 });
    expect(res.proven).toBe(true);
    expect(res.best.value).toBeCloseTo(truth, 6);
  });

  it('spirit: a spirit proc row with spirit shred only in a completion (bullet resist 100% too)', () => {
    const both100 = { ...SETTINGS, target: { ...SETTINGS.target, bulletResistPct: 100, spiritResistPct: 100 } };
    const p = restricted(ds, { heroKey: 'hero_inferno', souls: 9000, measure: { kind: 'weapon' }, settings: both100 }, [TESLA, MYSTIC_VULN, HV_MAG]);
    for (const partial of [[], [TESLA]]) {
      const truth = truthOver(ds, p, partial);
      expect(truth).toBeGreaterThan(0);
      atLeast(tangentOnly(p, partial), truth);
      atLeast(boundWith(prepareBound(ds, p), partial, compatible(p, partial)), truth);
    }
    const res = phase2(ds, p, { items: [HV_MAG], abilities: NONE, value: 0, ehp: 0 }, { deadlineMs: 60_000 });
    expect(res.proven).toBe(true);
    expect(res.best.value).toBeCloseTo(truthOver(ds, p, []), 6);
  });
});

describe('I2: the incumbent is re-scored', () => {
  it('a stale incumbent value cannot prune the search or be reported as proven', () => {
    const r = req({ souls: 3000, measure: { kind: 'weapon' }, timeLimitMs: 20_000 });
    const fresh = optimise(ds, r);
    if (fresh.status === 'infeasible') throw new Error(fresh.reason);
    expect(fresh.proven).toBe(true);
    // a feasible item set carrying a value from other settings
    const stale: Scored = { items: [HV_MAG], abilities: NONE, value: 1e9, ehp: 1e9 };
    const res = optimise(ds, r, { incumbent: stale });
    if (res.status === 'infeasible') throw new Error(res.reason);
    expect(res.best.value).toBeCloseTo(fresh.best.value, 9);
    expect(res.best.value).toBeLessThan(1e9);
  });

  it('phase 2 re-scores its incumbent too', () => {
    const p = restricted(ds, { heroKey: 'hero_inferno', souls: 3200, measure: { kind: 'weapon' } }, [HV_MAG, CQC, HS_BOOSTER]);
    const truth = truthOver(ds, p, []);
    const res = phase2(ds, p, { items: [HV_MAG], abilities: NONE, value: 1e9, ehp: 0 }, { deadlineMs: 60_000 });
    expect(res.best.value).toBeCloseTo(truth, 6);
  });
});

describe('I3: latent holes', () => {
  it('tangent: a proc cooldown that shrinks with spirit power is taken at the spirit power ceiling', () => {
    // Tesla Bullets with a long cooldown that spirit power shortens (allowed by M40.1) and a large shock: the cap binds
    const data = mapItem(ds, TESLA, (i) => ({
      ...i,
      props: {
        ...i.props,
        ProcCooldown: { ...i.props.ProcCooldown!, value: { base: 3, scales: [{ type: 'spirit', coef: -0.02, multiply: false }] } },
        DamagePerChain: { ...i.props.DamagePerChain!, value: { base: 400, scales: [] } },
      },
    }));
    const p = restricted(data, { heroKey: 'hero_inferno', souls: 9600, measure: { kind: 'weapon' } }, [TESLA, BOUNDLESS, ...SPIRIT_ITEMS]);
    for (const partial of [[TESLA], [TESLA, BOUNDLESS]]) atLeast(tangentOnly(p, partial, data), truthOver(data, p, partial));
  });

  it('tangent: hero fire rate % spirit scaling (A8, when roundsPerSecond scaling is 0) is in the model', () => {
    const data = { ...ds, heroes: ds.heroes.map((h) => (h.key === 'hero_inferno' ? { ...h, spiritScaling: { ...h.spiritScaling, roundsPerSecond: 0, fireRatePct: 2 } } : h)) } as Dataset;
    const p = restricted(data, { heroKey: 'hero_inferno', souls: 9600, measure: { kind: 'weapon' } }, [BOUNDLESS, ...SPIRIT_ITEMS, HV_MAG]);
    for (const partial of [[], [BOUNDLESS]]) atLeast(tangentOnly(p, partial, data), truthOver(data, p, partial));
  });

  it('negate: a damage prop whose negated value falls as spirit power rises fails M40.1', () => {
    const data = mapItem(ds, TESLA, (i) => ({
      ...i,
      props: { ...i.props, DamagePerChain: { ...i.props.DamagePerChain!, value: { base: -33, scales: [{ type: 'spirit', coef: 0.19, multiply: false }] } } },
      damage: (i.damage as Array<Record<string, unknown>>).map((d) => (d.id === 'proc' ? { ...d, amount: { prop: 'DamagePerChain', negate: true } } : d)) as typeof i.damage,
    }));
    const p = restricted(data, { souls: 9000 }, [TESLA]);
    const prep = prepareBound(data, p);
    expect(prep.ok).toBe(false);
    expect(prep.reasons.join(' ')).toContain('DamagePerChain');
  });

  it('cooldown %: a node whose ceiling would push a cooldown to 0 or below gets no finite bound', () => {
    // ability cooldown 120% would make every cooldown ≤ 0, which the engine reads as "one cast" (fewer casts, not more)
    const data = mapItem(ds, CDR, (i) => ({ ...i, props: { ...i.props, CooldownReduction: { ...i.props.CooldownReduction!, value: { base: 120, scales: [] } } } }));
    const spec: MeasureSpec = { kind: 'fight', windowSeconds: 30 };
    const p = restricted(data, { heroKey: 'hero_inferno', souls: 9000, measure: spec }, [CDR, HV_MAG]);
    const prep = prepareBound(data, p);
    for (const partial of [[], [HV_MAG]]) atLeast(boundWith(prep, partial, compatible(p, partial)), truthOver(data, p, partial));
  });

  it('refresh build-up: one that triggers a compounding or ramp row fails M40.1', () => {
    const data = mapItem(ds, TOXIC, (i) => ({
      ...i,
      damage: (i.damage as Array<Record<string, unknown>>).map((d) => (d.id === 'bleed' ? { ...d, of: 'current', compounding: true } : d)) as typeof i.damage,
    }));
    const p = restricted(data, { souls: 9000 }, [TOXIC]);
    const prep = prepareBound(data, p);
    expect(prep.ok).toBe(false);
    expect(prep.reasons.join(' ')).toContain(TOXIC);
  });

  it('fight: an extra cast gated by a ramping stack condition reads it at its cap, as the fight does', () => {
    const data = mapItem(ds, ECHO, (i) => ({
      ...i,
      conditions: i.conditions.map((c) => (c.id === 'item.upgrade_ability_power_shard.used' ? { kind: 'stacks', id: c.id, label: c.label, max: { const: 1 }, default: 0, ramp: { secondsToMax: { const: 1 }, cap: { const: 1 } } } : c)) as typeof i.conditions,
    }));
    const spec: MeasureSpec = { kind: 'fight', windowSeconds: 10 };
    const p = restricted(data, { heroKey: 'hero_inferno', souls: 9000, measure: spec }, [ECHO]);
    const prep = prepareBound(data, p);
    atLeast(boundWith(prep, [ECHO], compatible(p, [ECHO])), truthOver(data, p, [ECHO]));
  });

  it('page chain: the rate envelope covers M23 for every chance, including above 100%', () => {
    // M23 (engine): hps / max(1, floor(hps × cd + 100 / chance)) when cd > 0 and chance > 0
    const m23 = (h: number, c: number, cd: number): number => h / Math.max(1, Math.floor(h * cd + 100 / c + 1e-9));
    for (const h of [0.5, 1, 2.7, 4, 6.3, 9.5, 13, 21]) {
      for (const c of [1, 5, 15, 20, 35, 50, 75, 99, 100, 120, 150, 200, 400]) {
        for (const cd of [0.05, 0.2, 0.37, 0.5, 1, 1.9, 2.1, 3]) {
          const env = pageChainRateCeil(h, c, cd);
          expect(env).toBeGreaterThanOrEqual(m23(h, c, cd) * (1 - 1e-12));
        }
      }
    }
  });
});

describe('M42: ground effects (Alchemical Fire at 1.5 s, zone toggle on)', () => {
  const AF = 'upgrade_thermal_detonator';
  const FLASK_ON = { 'item.upgrade_thermal_detonator.flask_active': true };
  const at = (stay: number, conditions: Record<string, boolean | number> = FLASK_ON): OptimiseRequest['settings'] =>
    ({ ...SETTINGS, conditions, combat: { ...SETTINGS.combat, groundStaySeconds: stay } });

  it('the fight with the flask: the bound is at least the optimum and phase 2 proves the true best', () => {
    for (const T of [3, 10, 30]) {
      const spec: MeasureSpec = { kind: 'fight', windowSeconds: T };
      const p = restricted(ds, { heroKey: 'hero_inferno', souls: 9000, measure: spec, settings: at(1.5) }, [AF, HV_MAG, SHREDDER, CQC]);
      const prep = prepareBound(ds, p);
      expect(prep.ok).toBe(true);
      for (const partial of [[], [AF], [AF, HV_MAG]]) atLeast(boundWith(prep, partial, compatible(p, partial)), truthOver(ds, p, partial));
      const res = phase2(ds, p, { items: [HV_MAG], abilities: NONE, value: 0, ehp: 0 }, { deadlineMs: 60_000 });
      expect(res.proven).toBe(true);
      expect(res.best.value).toBeCloseTo(truthOver(ds, p, []), 6);
    }
  });

  it('weapon and combo with the flask at 1.5 s', () => {
    for (const kind of ['weapon', 'combo'] as const) {
      const p = restricted(ds, { heroKey: 'hero_inferno', souls: 9000, measure: { kind }, settings: at(1.5) }, [AF, HV_MAG, SHREDDER]);
      const prep = prepareBound(ds, p);
      for (const partial of [[], [AF]]) atLeast(boundWith(prep, partial, compatible(p, partial)), truthOver(ds, p, partial));
    }
  });

  it('the real fight with the zone toggle on is at most the same build with the toggle on throughout', () => {
    // the bound counts a toggle exactly as set (M40.2), i.e. on for the whole fight; M42 counts it on only while covered
    const p = restricted(ds, { heroKey: 'hero_haze', souls: 9000, measure: { kind: 'fight', windowSeconds: 10 }, settings: at(1.5) }, [AF, HV_MAG]);
    const zoned = truthOver(ds, p, [AF]);
    const off = truthOver(ds, { ...p, req: { ...p.req, settings: at(1.5, { 'item.upgrade_thermal_detonator.flask_active': false }) } }, [AF]);
    expect(zoned).toBeGreaterThan(off); // the 1.5 s of shred count
    atLeast(boundWith(prepareBound(ds, p), [AF], compatible(p, [AF])), zoned);
  });

  it('a steady zone DoT cast near the end of the window: its per-use damage, not rate × time left (M40.7)', () => {
    // The flask without its ramp (a steady 4500 dps, 0.5 s ticks) on a 2.9 s cooldown, T = 3: the cast at 2.9 has 0.1 s left.
    // At 0.5 s in the area it deals 2 ticks (4500 per use) spread over 0.5 s: 4500 × 0.1 / 0.5 = 900 > rate × time left = 450.
    // (Before the M40.7 zone rule the bound read 5840.7 against a true 6275.2.)
    const data = mapItem(ds, AF, (i) => ({
      ...i,
      props: { ...i.props, AbilityCooldown: { ...i.props.AbilityCooldown!, value: { base: 2.9, scales: [] } }, DPS: { ...i.props.DPS!, value: { base: 4500, scales: [] } } },
      damage: (i.damage as Array<Record<string, unknown>>).map(({ ramp: _ramp, ...d }) => d) as typeof i.damage,
    }));
    const p = restricted(data, { heroKey: 'hero_inferno', souls: 9000, measure: { kind: 'fight', windowSeconds: 3 }, settings: at(0.5, {}) }, [AF]);
    const prep = prepareBound(data, p);
    expect(prep.ok).toBe(true);
    atLeast(boundWith(prep, [AF], compatible(p, [AF])), truthOver(data, p, [AF]));
  });
});

describe('M49: channel weapon locks (A157)', () => {
  // Channel heroes with their ultimate unlocked: more cooldown reduction means more channel casts and so less firing time. The
  // weapon term (M40.7) bounds the weapon at its full firing time, which a lock only lowers, so no bound term relies on the
  // fight value rising with cooldown reduction.
  const POOL = [CDR, 'upgrade_imbued_duration_extender', 'upgrade_improved_spirit', HV_MAG, TESLA, MYSTIC_VULN];
  for (const hero of ['hero_bebop', 'hero_dynamo', 'hero_gigawatt', 'hero_krill', 'hero_yamato']) {
    it(`${hero}: the weapon falls with cooldown reduction while the bound stays at least the optimum (any / gun / spirit)`, { timeout: 300_000 }, () => {
      for (const damage of ['any', 'gun', 'spirit'] as const) {
        const spec: MeasureSpec = { kind: 'fight', windowSeconds: 30, damage };
        const p = restricted(ds, { heroKey: hero, souls: 16000, measure: spec }, POOL);
        const prep = prepareBound(ds, p);
        expect(prep.ok).toBe(true);
        for (const partial of [[], [CDR], [TESLA]]) {
          const truth = truthOver(ds, p, partial);
          const ub = boundWith(prep, partial, compatible(p, partial));
          expect(ub, `${hero} ${damage} [${partial.join(',')}]`).toBeGreaterThanOrEqual(truth - 1e-9 * Math.max(1, Math.abs(truth)));
        }
      }
    });
  }
  it('not cast (M49): the bound is at least the optimum when the best build leaves a channel uncast', { timeout: 300_000 }, () => {
    // Gun never casts a channel; with the weapon pool under any, Seven's Storm Cloud (7-14 s lock) costs more gun than it deals
    const p = restricted(ds, { heroKey: 'hero_gigawatt', souls: 16000, measure: { kind: 'fight', windowSeconds: 10, damage: 'gun' } }, POOL);
    const items = [HV_MAG, TESLA];
    const f = fightDamage(ds, toInput(p, items, [3, 3, 3, 3]), 10, 'gun');
    expect(f.bySource['citadel_ability_storm_cloud.cloud']).toBe(0);
    expect(f.gun).toBeGreaterThan(0);
    for (const damage of ['any', 'gun'] as const) {
      const q = restricted(ds, { heroKey: 'hero_gigawatt', souls: 16000, measure: { kind: 'fight', windowSeconds: 10, damage } }, POOL);
      const prep = prepareBound(ds, q);
      for (const partial of [[HV_MAG], [HV_MAG, TESLA]]) {
        const truth = truthOver(ds, q, partial);
        expect(boundWith(prep, partial, compatible(q, partial))).toBeGreaterThanOrEqual(truth - 1e-9 * Math.max(1, Math.abs(truth)));
      }
    }
  });
  it('the lock is real: Bebop at T3 over 90 s loses weapon damage with Superior Cooldown (a second Hyper Beam at 80 s)', () => {
    const p = restricted(ds, { heroKey: 'hero_bebop', souls: 16000, measure: { kind: 'fight', windowSeconds: 30 } }, POOL);
    const fight = (items: string[]) => fightDamage(ds, toInput(p, items, [3, 3, 3, 3]), 90);
    const plain = fight([]);
    const cdr = fight([CDR]);
    expect(cdr.abilities).toBeGreaterThan(plain.abilities);
    expect(cdr.gun).toBeLessThan(plain.gun);
  });
});
