/**
 * Task 4 gate findings (C1, I2, I3): regression tests for the M40 bound's soundness. Each case is one where a bound below the
 * true optimum (or a stale incumbent) would let phase 2 report a false "proven".
 */
import { describe, expect, it } from 'vitest';
import { computeBuild, effectiveHp, fightDamage } from '@dbm/engine';
import type { Ability, ConditionDef, DamageProfile, Dataset, MeasureSpec } from '@dbm/schema';
import { Dataset as DatasetSchema } from '@dbm/schema';
import { bestTiers, boundWith, exactScore, buildProblem, compatible, isSearchFeasible, lpKnapsack, optimise, pageChainRateCeil, phase2, prepareBound, relevanceContext, relevantStats, tangentBound, toInput, weaponRows } from '../src/index.ts';
import type { OptimiseRequest, Problem, Scored } from '../src/index.ts';
import { loadDataset, req, SETTINGS } from './helpers.ts';
import { CHARGES_HERO, FORMS_HERO, MISSING_HERO, MODS_HERO, MOD_IDS, SCALES_HERO, mapAbility, prop, withAbilityForms, withChargedForms, withMissingHealthHit, withoutCharges, withAbilityModifiers, withUnstackedCharges, withWeaponScales } from './abilityForms.ts';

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

/**
 * Brute-force optimum over every feasible completion of `partial`: `exactScore` (phase 2's own: the best tier set whose
 * effective health meets `minEhp`, so a tier set that gives health or resist is not lost to a better-valued one that does not).
 */
function truthOver(data: Dataset, p: Problem, partial: string[]): number {
  let best = -Infinity;
  const n = p.candidates.length;
  const lockedKeys = p.locked.map((c) => c.key);
  for (let mask = 0; mask < 1 << n; mask++) {
    const items = [...lockedKeys, ...p.candidates.filter((_, i) => (mask >> i) & 1).map((c) => c.key)];
    if (!partial.every((k) => items.includes(k)) || !isSearchFeasible(p, items)) continue;
    const sc = exactScore(data, p, items);
    if (sc !== null) best = Math.max(best, sc.value);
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
  for (const [i, v] of prep.abilityVec) X[i]! += v; // M56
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

describe('M50–M52: products, percent bonuses, health scaling, percent-of-health hits (ability rows only)', () => {
  const data = withAbilityForms(ds);
  const SPIRIT_POOL = ['upgrade_improved_spirit', BOUNDLESS, MYSTIC_VULN, CDR, 'upgrade_imbued_duration_extender', 'upgrade_magic_burst'];
  const at = (health: number): OptimiseRequest['settings'] => ({ ...SETTINGS, target: { ...SETTINGS.target, currentHealthPct: health, spiritResistPct: 20 } });

  it('the synthetic dataset is valid data, and the forms change the numbers (so the checks below test them)', () => {
    expect(() => DatasetSchema.parse(data)).not.toThrow();
    const p = restricted(data, { heroKey: FORMS_HERO, souls: 9000, measure: { kind: 'combo' }, settings: at(10) }, SPIRIT_POOL);
    const input = toInput(p, ['upgrade_improved_spirit'], [3, 3, 3, 3]);
    const rows = computeBuild(data, input).sources;
    expect(rows.find((s) => s.id === 'ability_fire_bomb.execute')?.perUse).toBeCloseTo(250, 9); // 100% of 10% of 2500
    const plain = computeBuild(ds, input).summary.fullComboDamage;
    expect(computeBuild(data, input).summary.fullComboDamage).toBeGreaterThan(plain);
  });

  for (const health of [100, 40, 20]) {
    it(`bound >= brute force at ${health}% target health: combo and fight (any / spirit), Lane and Early`, { timeout: 300_000 }, () => {
      for (const [souls, extra] of [[3000, HV_MAG], [9000, TESLA]] as const) {
        for (const spec of [{ kind: 'combo' }, { kind: 'fight', windowSeconds: 10 }, { kind: 'fight', windowSeconds: 20, damage: 'spirit' }] as MeasureSpec[]) {
          // the pool as far as the problem keeps it (souls and the measure's relevance filter drop some)
          const p0 = buildProblem(data, req({ heroKey: FORMS_HERO, souls, measure: spec, settings: at(health) }));
          if ('status' in p0) throw new Error(p0.reason);
          const p: Problem = { ...p0, candidates: p0.candidates.filter((c) => [...SPIRIT_POOL, extra].includes(c.key)) };
          expect(p.candidates.length).toBeGreaterThanOrEqual(3);
          const prep = prepareBound(data, p);
          expect(prep.reasons).toEqual([]);
          for (const partial of [[], ['upgrade_improved_spirit'], [CDR]]) {
            const truth = truthOver(data, p, partial);
            if (truth === -Infinity) continue;
            const ub = boundWith(prep, partial, compatible(p, partial));
            expect(Number.isFinite(ub), `${health}% ${souls} ${spec.kind}: a finite bound`).toBe(true);
            atLeast(ub, truth);
          }
        }
      }
    });
  }

  describe('M40.1: the preconditions catch a form that could fall as the stats rise', () => {
    const fails = (d: Dataset, needle: string): void => {
      const p = restricted(d, { heroKey: FORMS_HERO, souls: 9000, measure: { kind: 'combo' } }, [CDR]);
      const prep = prepareBound(d, p);
      expect(prep.ok).toBe(false);
      expect(prep.reasons.join('\n')).toContain(needle);
      expect(boundWith(prep, [], compatible(p, []))).toBe(Infinity);
    };
    const setProp = (key: string, prop: string, value: { base: number; scales: Array<{ type: 'spirit' | 'duration'; coef: number; multiply: boolean }> }) =>
      mapAbility(data, key, (a) => { a.props[prop] = { ...a.props[prop]!, value }; });
    it('a product factor with a negative spirit coefficient (it falls as spirit power rises)', () => {
      fails(setProp('ability_incendiary_projectile', 'Hits', { base: 3, scales: [{ type: 'spirit', coef: -0.01, multiply: false }] }), 'ability_incendiary_projectile.Hits');
    });
    it('A6 (S8): an upgrade scale with multiply scales the existing coefficient of its type, as in the engine (not appended)', () => {
      const t3 = (prop: string, scales: Array<{ type: 'spirit'; coef: number; multiply: boolean }>) => mapAbility(data, 'ability_incendiary_projectile', (a) => {
        a.upgrades[2]!.deltas[prop] = { op: 'add', value: 0, scales };
      });
      // Hits has no spirit scale: the engine adds nothing, so a negative multiply coefficient is not a negative slope
      const ok = t3('Hits', [{ type: 'spirit', coef: -1, multiply: true }]);
      expect(() => DatasetSchema.parse(ok)).not.toThrow();
      const p = restricted(ok, { heroKey: FORMS_HERO, souls: 9000, measure: { kind: 'combo' } }, [CDR]);
      expect(prepareBound(ok, p).reasons).toEqual([]);
      // Damage's 0.6 spirit coefficient × −1 at T3 is a negative slope in a product factor
      fails(t3('Damage', [{ type: 'spirit', coef: -1, multiply: true }]), 'ability_incendiary_projectile.Damage');
    });
    it('a product factor below 0 at zero stats (a negative factor turns a rising one into a falling product)', () => {
      fails(setProp('ability_incendiary_projectile', 'Hits', { base: -3, scales: [] }), 'ability_incendiary_projectile.Hits');
      fails(mapAbility(data, 'ability_flame_dash', (a) => {
        a.damage = a.damage.map((d) => (d.kind === 'dot' ? { ...d, dps: { product: [{ prop: 'DPS' }, { const: -1.5 }] } } : d));
      }), 'ability_flame_dash.dps');
    });
    it('a percent bonus below 0 at zero stats, or with a negative coefficient', () => {
      fails(setProp('ability_flame_dash', 'BonusPct', { base: -25, scales: [] }), 'ability_flame_dash.BonusPct');
      fails(setProp('ability_incendiary_projectile', 'BonusPct', { base: 20, scales: [{ type: 'spirit', coef: -0.1, multiply: false }] }), 'ability_incendiary_projectile.BonusPct');
      fails(mapAbility(data, 'ability_incendiary_projectile', (a) => {
        a.damage = a.damage.map((d) => ({ ...d, multipliers: [{ pct: { const: -10 }, condition: null, minTier: 0 }] }));
      }), 'ability_incendiary_projectile.damage');
    });
    it('an amount below 0 under a percent bonus (a larger bonus would lower it)', () => {
      fails(setProp('ability_flame_dash', 'DPS', { base: -30, scales: [{ type: 'spirit', coef: 0.7, multiply: false }] }), 'ability_flame_dash.DPS');
      fails(mapAbility(data, 'ability_incendiary_projectile', (a) => {
        a.damage = a.damage.map((d) => (d.kind === 'instant' ? { ...d, amount: { const: -5 } } : d));
      }), 'an amount below 0 (amount)');
    });
    it('a health-scaling threshold that scales (the interpolation would move with the stats)', () => {
      fails(mapAbility(data, 'ability_fire_bomb', (a) => {
        a.props.FromPct = { ...a.props.MaxDamage!, key: 'FromPct', value: { base: 100, scales: [{ type: 'spirit', coef: 0.1, multiply: false }] } };
        a.damage = a.damage.map((d) => (d.kind === 'instant' && d.healthScaling ? { ...d, healthScaling: { ...d.healthScaling, fromPct: { prop: 'FromPct' } } } : d));
      }), 'ability_fire_bomb.FromPct');
    });
    it('a product in a cooldown field (a product has no "shrinks only" reading)', () => {
      fails(mapAbility(data, 'ability_incendiary_projectile', (a) => {
        a.damage = [{ ...(a.damage[0] as object), kind: 'on_hit_proc', trigger: 'ability_damage', amount: { const: 1 }, procChancePct: null, extraTargets: null, cooldown: { product: [{ prop: 'Hits' }, { const: 2 }] } } as DamageProfile];
      }), 'product');
    });
    it('a new form on an item row (ability rows only)', () => {
      const d = mapItem(data, TESLA, (i) => ({ ...i, damage: (i.damage as DamageProfile[]).map((p) => (p.kind === 'on_hit_proc' ? { ...p, multipliers: [{ pct: { const: 10 }, condition: null, minTier: 0 }] } : p)) }));
      const p = restricted(d, { heroKey: FORMS_HERO, souls: 9000, measure: { kind: 'weapon' } }, [TESLA]);
      const prep = prepareBound(d, p);
      expect(prep.ok).toBe(false);
      expect(prep.reasons.join('\n')).toContain(`${TESLA}`);
    });
    it('a product in an item modifier value or condition ref (M40.1: the bound fails too, not only the Dataset check)', () => {
      const mod = mapItem(data, TESLA, (i) => ({ ...i, modifiers: [...i.modifiers, { id: 'synth_prod', stat: 'spirit_power', target: 'self', value: { product: [{ const: 2 }, { const: 3 }] }, scope: 'all', condition: null, minTier: 0, citation: null, assumptions: [], approximate: false } as Dataset['items'][number]['modifiers'][number]] }));
      const cond = mapItem(data, TESLA, (i) => ({ ...i, conditions: [...i.conditions, { kind: 'stacks', id: `item.${TESLA}.synth_prod`, label: 's', max: { product: [{ const: 2 }, { const: 3 }] }, default: 0 } as Dataset['items'][number]['conditions'][number]] }));
      for (const [what, d] of [['modifier', mod], ['condition', cond]] as const) {
        const p = restricted(d, { heroKey: FORMS_HERO, souls: 9000, measure: { kind: 'weapon' } }, [TESLA]);
        const prep = prepareBound(d, p);
        expect(prep.ok, what).toBe(false);
        expect(prep.reasons.join('\n'), what).toContain(`${TESLA}: a product (M50) in an item ${what}`);
      }
    });
  });
});

describe('M53: ability charges (more charges and more cooldown reduction only add casts)', () => {
  const data = withChargedForms(ds);
  const EXTRA = 'upgrade_extra_charge';
  const RAPID = 'upgrade_rapid_recharge';
  const POOL = [EXTRA, RAPID, CDR, 'upgrade_improved_spirit', 'upgrade_imbued_duration_extender'];
  const specs: MeasureSpec[] = [
    { kind: 'combo' }, { kind: 'fight', windowSeconds: 10 }, { kind: 'fight', windowSeconds: 20, damage: 'spirit' }, { kind: 'fight', windowSeconds: 30, damage: 'gun' },
  ];

  it('the synthetic dataset is valid data, and the charges change the numbers (so the checks below test them)', () => {
    expect(() => DatasetSchema.parse(data)).not.toThrow();
    const p = restricted(data, { heroKey: CHARGES_HERO, souls: 9000, measure: { kind: 'combo' } }, POOL);
    const input = (items: string[]) => toInput(p, items, [3, 3, 3, 3]);
    const rows = computeBuild(data, input([EXTRA])).sources;
    expect(rows.find((s) => s.id === 'synth_barrage.damage_per_projectile')?.charges).toEqual({ count: 4, gapSeconds: 2 });
    expect(rows.find((s) => s.id === 'synth_plasma_flux.beam')?.charges).toEqual({ count: 3, gapSeconds: 4 });
    expect(rows.find((s) => s.id === 'synth_pulse.area')?.charges).toEqual({ count: 4, gapSeconds: 1 });
    // more charges: a larger combo and fight
    expect(computeBuild(data, input([EXTRA])).summary.fullComboDamage).toBeGreaterThan(computeBuild(data, input([])).summary.fullComboDamage);
    expect(fightDamage(data, input([EXTRA]), 10, 'spirit').total).toBeGreaterThan(fightDamage(data, input([]), 10, 'spirit').total);
    // and than the same hero without charges
    expect(computeBuild(data, input([])).summary.fullComboDamage).toBeGreaterThan(computeBuild(ds, input([])).summary.fullComboDamage);
  });

  for (const souls of [9000, 16000]) {
    it(`synthetic charged hero (instant, channel, zone): bound >= brute force at ${souls} souls, combo and fight (any / spirit / gun)`, { timeout: 300_000 }, () => {
      for (const spec of specs) {
        const p0 = buildProblem(data, req({ heroKey: CHARGES_HERO, souls, measure: spec }));
        if ('status' in p0) throw new Error(p0.reason);
        const p: Problem = { ...p0, candidates: p0.candidates.filter((c) => [...POOL, TESLA].includes(c.key)) };
        expect(p.candidates.length).toBeGreaterThanOrEqual(4);
        const prep = prepareBound(data, p);
        expect(prep.reasons).toEqual([]);
        for (const partial of [[], [EXTRA], [CDR], [RAPID]]) {
          if (!partial.every((k) => p.candidates.some((c) => c.key === k))) continue;
          const truth = truthOver(data, p, partial);
          if (truth === -Infinity) continue;
          const ub = boundWith(prep, partial, compatible(p, partial));
          expect(Number.isFinite(ub), `${souls} ${spec.kind}: a finite bound`).toBe(true);
          atLeast(ub, truth);
        }
      }
    });
  }

  for (const hero of ['hero_gigawatt', 'hero_forge']) {
    it(`${hero} (real charged abilities: Lightning Ball, Mini Turret): bound >= brute force with charge items in the pool`, { timeout: 300_000 }, () => {
      for (const spec of specs) {
        const p0 = buildProblem(ds, req({ heroKey: hero, souls: 12000, measure: spec }));
        if ('status' in p0) throw new Error(p0.reason);
        const p: Problem = { ...p0, candidates: p0.candidates.filter((c) => [...POOL, TESLA].includes(c.key)) };
        const prep = prepareBound(ds, p);
        expect(prep.reasons).toEqual([]);
        for (const partial of [[], [EXTRA], [RAPID]]) {
          if (!partial.every((k) => p.candidates.some((c) => c.key === k))) continue;
          const truth = truthOver(ds, p, partial);
          if (truth === -Infinity) continue;
          atLeast(boundWith(prep, partial, compatible(p, partial)), truth);
        }
      }
    });
  }

  it('S17: chargesStack false bounds exactly as the uncharged ability (and at least the optimum)', { timeout: 300_000 }, () => {
    // a pool with no appliesTo: charged modifier, so the only difference between the two datasets is the charges themselves
    const plainPool = [CDR, 'upgrade_improved_spirit', 'upgrade_imbued_duration_extender', TESLA];
    const unstacked = withUnstackedCharges(ds);
    const plain = withoutCharges(ds);
    for (const spec of specs) {
      const pa = restricted(unstacked, { heroKey: CHARGES_HERO, souls: 12000, measure: spec }, plainPool);
      const pb = restricted(plain, { heroKey: CHARGES_HERO, souls: 12000, measure: spec }, plainPool);
      const prepA = prepareBound(unstacked, pa);
      const prepB = prepareBound(plain, pb);
      expect(prepA.reasons).toEqual([]);
      for (const partial of [[], [CDR]]) {
        const ubA = boundWith(prepA, partial, compatible(pa, partial));
        expect(ubA, `${spec.kind} [${partial.join(',')}]`).toBe(boundWith(prepB, partial, compatible(pb, partial)));
        const truth = truthOver(unstacked, pa, partial);
        expect(truth).toBe(truthOver(plain, pb, partial));
        atLeast(ubA, truth);
      }
    }
    // with the charge items in the pool (their appliesTo: charged spirit power still reaches it) the bound still holds
    const p = restricted(unstacked, { heroKey: CHARGES_HERO, souls: 12000, measure: { kind: 'fight', windowSeconds: 20 } }, [EXTRA, RAPID, CDR, 'upgrade_improved_spirit']);
    const prep = prepareBound(unstacked, p);
    for (const partial of [[], [EXTRA], [RAPID]]) atLeast(boundWith(prep, partial, compatible(p, partial)), truthOver(unstacked, p, partial));
  });

  it('M40.1: a gap between charges that grows with spirit power fails the precondition (more spirit power, fewer casts)', () => {
    const d = mapAbility(data, 'synth_barrage', (a) => {
      a.props.AbilityCooldownBetweenCharge = { ...a.props.AbilityCooldownBetweenCharge!, value: { base: 2, scales: [{ type: 'spirit', coef: 0.05, multiply: false }] } };
    });
    const p = restricted(d, { heroKey: CHARGES_HERO, souls: 9000, measure: { kind: 'fight', windowSeconds: 10 } }, [CDR]);
    const prep = prepareBound(d, p);
    expect(prep.ok).toBe(false);
    expect(prep.reasons.join('\n')).toContain('synth_barrage.AbilityCooldownBetweenCharge');
    expect(boundWith(prep, [], compatible(p, []))).toBe(Infinity);
  });
});

describe('S10: a percentage of missing health (M52 of: missing)', () => {
  const data = withMissingHealthHit(ds);
  const POOL = ['upgrade_improved_spirit', BOUNDLESS, MYSTIC_VULN, CDR, 'upgrade_magic_burst', HV_MAG];
  const at40: OptimiseRequest['settings'] = { ...SETTINGS, target: { ...SETTINGS.target, currentHealthPct: 40, spiritResistPct: 20 } };
  it('the row deals (5 + 0.02 SP)% of the 1500 missing health at 40%', () => {
    const p = restricted(data, { heroKey: MISSING_HERO, souls: 9000, measure: { kind: 'combo' }, settings: at40 }, POOL);
    const r = computeBuild(data, toInput(p, [], [0, 'locked', 'locked', 'locked']));
    const sp = r.stats.spirit_power.value; // the boons' spirit power at 9000 souls
    expect(sp).toBeGreaterThan(0);
    expect(r.sources.find((s) => s.id === 'synth_barrage.missing')!.perHit.raw).toBeCloseTo(((5 + 0.02 * sp) / 100) * 1500, 9);
  });
  it('bound >= brute force at 40% target health: combo and fight (any / spirit)', { timeout: 300_000 }, () => {
    for (const spec of [{ kind: 'combo' }, { kind: 'fight', windowSeconds: 10 }, { kind: 'fight', windowSeconds: 20, damage: 'spirit' }] as MeasureSpec[]) {
      const p = restricted(data, { heroKey: MISSING_HERO, souls: 9000, measure: spec, settings: at40 }, POOL.filter((k) => spec.kind !== 'combo' || k !== HV_MAG));
      const prep = prepareBound(data, p);
      expect(prep.reasons).toEqual([]);
      for (const partial of [[], ['upgrade_improved_spirit'], [CDR]]) {
        const truth = truthOver(data, p, partial);
        if (truth === -Infinity) continue;
        atLeast(boundWith(prep, partial, compatible(p, partial)), truth);
      }
    }
  });
});

describe('M54: weapon and melee scales on ability values (the weapon and melee boosters now reach ability rows)', () => {
  const data = withWeaponScales(ds);
  const TITAN = 'upgrade_titan_round';
  const MELEE_CHARGE = 'upgrade_melee_charge';
  const LIFESTRIKE = 'upgrade_lifestrike_gauntlets';
  const POOL = [TITAN, HV_MAG, MELEE_CHARGE, LIFESTRIKE, 'upgrade_improved_spirit', CDR];
  const specs: MeasureSpec[] = [
    { kind: 'combo' }, { kind: 'fight', windowSeconds: 10 }, { kind: 'fight', windowSeconds: 20, damage: 'spirit' }, { kind: 'fight', windowSeconds: 15, damage: 'gun' },
  ];

  it('the synthetic dataset is valid data, and weapon %, melee %, heavy melee % and spirit power each raise the scaled rows', () => {
    expect(() => DatasetSchema.parse(data)).not.toThrow();
    const p = restricted(data, { heroKey: SCALES_HERO, souls: 9000, measure: { kind: 'combo' } }, POOL);
    const row = (items: string[], id: string): number => computeBuild(data, toInput(p, items, [3, 3, 3, 3])).sources.find((s) => s.id === id)!.perHit.raw;
    for (const id of ['ability_warden_crowd_control.kick', 'ability_warden_crowd_control.slam', 'ability_warden_lock_down.blast', 'ability_warden_lock_down.shot']) {
      expect(row([TITAN], id), `${id} with weapon %`).toBeGreaterThan(row([], id));
    }
    expect(row([MELEE_CHARGE], 'ability_warden_crowd_control.kick')).toBeGreaterThan(row([], 'ability_warden_crowd_control.kick'));
    expect(row([MELEE_CHARGE], 'ability_warden_crowd_control.slam')).toBeGreaterThan(row([LIFESTRIKE], 'ability_warden_crowd_control.slam'));
    expect(row(['upgrade_improved_spirit'], 'ability_warden_crowd_control.slam')).toBeGreaterThan(row([], 'ability_warden_crowd_control.slam'));
    expect(row(['upgrade_improved_spirit'], 'ability_warden_lock_down.shot')).toBeGreaterThan(row([], 'ability_warden_lock_down.shot'));
  });

  it('relevance: the weapon and melee items stay in the pool for every measure and build type', () => {
    for (const spec of specs) {
      const p = buildProblem(data, req({ heroKey: SCALES_HERO, souls: 9000, measure: spec }));
      if ('status' in p) throw new Error(p.reason);
      expect(p.candidates.map((c) => c.key), JSON.stringify(spec)).toEqual(expect.arrayContaining([TITAN, HV_MAG, MELEE_CHARGE, 'upgrade_crushing_fists']));
    }
    // with no %-of-hit proc in the pool (the context then rests on the hero alone): a melee-scaled hero reads weapon % (melee at
    // 50%) and the melee stats in every measure; a weapon-scaled hero reads the weapon stats
    for (const heroKey of ['hero_bebop', 'hero_nano', SCALES_HERO]) {
      const ctx = relevanceContext(data, heroKey, [], false);
      for (const kind of ['combo', 'fight'] as const) {
        const st = relevantStats(kind, ctx);
        for (const k of ['weapon_damage_pct', 'melee_damage_pct', 'heavy_melee_damage_pct'] as const) expect(st.has(k), `${heroKey} ${kind} ${k}`).toBe(true);
      }
    }
    expect(relevanceContext(ds, 'hero_ratking', [], false).weaponFeedsCombo).toBe(true);
    // a hero with no such scale anywhere keeps the old answer
    expect(relevantStats('combo', relevanceContext(ds, 'hero_inferno', [], false)).has('melee_damage_pct')).toBe(false);
    // a hero whose only such rows are melee-scaled (Bebop's Grapple Arm, Calico's Leaping Slash): weapon-slot weapon % and melee
    // items are relevant to the combo too (before M54 a combo kept weapon items only for weapon-scaled heroes)
    for (const heroKey of ['hero_bebop', 'hero_nano']) {
      const p = buildProblem(ds, req({ heroKey, souls: 9000, measure: { kind: 'combo' } }));
      if ('status' in p) throw new Error(p.reason);
      expect(p.candidates.map((c) => c.key), heroKey).toEqual(expect.arrayContaining([TITAN, HV_MAG, MELEE_CHARGE, 'upgrade_crushing_fists']));
    }
  });

  for (const souls of [6000, 12000]) {
    it(`synthetic hero (melee, heavy melee, weapon %, weapon power): bound >= brute force at ${souls} souls, combo and fight (any / spirit / gun)`, { timeout: 300_000 }, () => {
      for (const spec of specs) {
        const p0 = buildProblem(data, req({ heroKey: SCALES_HERO, souls, measure: spec }));
        if ('status' in p0) throw new Error(p0.reason);
        const p: Problem = { ...p0, candidates: p0.candidates.filter((c) => POOL.includes(c.key)) };
        expect(p.candidates.length).toBeGreaterThanOrEqual(5);
        const prep = prepareBound(data, p);
        expect(prep.reasons).toEqual([]);
        for (const partial of [[], [TITAN], [MELEE_CHARGE], ['upgrade_improved_spirit']]) {
          if (!partial.every((k) => p.candidates.some((c) => c.key === k))) continue;
          const truth = truthOver(data, p, partial);
          if (truth === -Infinity) continue;
          const ub = boundWith(prep, partial, compatible(p, partial));
          expect(Number.isFinite(ub), `${souls} ${JSON.stringify(spec)}: a finite bound`).toBe(true);
          atLeast(ub, truth);
        }
      }
    });
  }

  for (const hero of ['hero_bebop', 'hero_ratking', 'hero_priest', 'hero_nano']) {
    it(`${hero} (real rows reading these scales): bound >= brute force with weapon and melee items in the pool`, { timeout: 300_000 }, () => {
      for (const spec of specs) {
        const p0 = buildProblem(ds, req({ heroKey: hero, souls: 9000, measure: spec }));
        if ('status' in p0) throw new Error(p0.reason);
        const p: Problem = { ...p0, candidates: p0.candidates.filter((c) => POOL.includes(c.key)) };
        const prep = prepareBound(ds, p);
        expect(prep.reasons).toEqual([]);
        for (const partial of [[], [TITAN], [MELEE_CHARGE]]) {
          if (!partial.every((k) => p.candidates.some((c) => c.key === k))) continue;
          const truth = truthOver(ds, p, partial);
          if (truth === -Infinity) continue;
          atLeast(boundWith(prep, partial, compatible(p, partial)), truth);
        }
      }
    });
  }

  describe('M40.1: a weapon or melee coefficient below 0 fails the precondition (more weapon or melee stats, less damage)', () => {
    const fails = (d: Dataset, needle: string): void => {
      const p = restricted(d, { heroKey: SCALES_HERO, souls: 9000, measure: { kind: 'combo' } }, [CDR]);
      const prep = prepareBound(d, p);
      expect(prep.ok).toBe(false);
      expect(prep.reasons.join('\n')).toContain(needle);
      expect(boundWith(prep, [], compatible(p, []))).toBe(Infinity);
    };
    const neg = (key: string, prop: string, type: 'melee' | 'heavy_melee' | 'weapon_damage_increase' | 'weapon_power', tier: 1 | 2 | 3 = 3) =>
      mapAbility(data, key, (a) => { a.upgrades[tier - 1]!.deltas[prop] = { op: 'add', value: 0, scales: [{ type, coef: -1, multiply: false }] }; });
    it('melee, at a reachable upgrade tier (the Puddle Punch shape before the A6 fix)', () => fails(neg('ability_warden_crowd_control', 'Kick', 'melee'), 'ability_warden_crowd_control.Kick'));
    it('heavy_melee', () => fails(neg('ability_warden_crowd_control', 'Slam', 'heavy_melee'), 'ability_warden_crowd_control.Slam'));
    it('weapon_damage_increase', () => fails(neg('ability_warden_lock_down', 'Blast', 'weapon_damage_increase', 1), 'ability_warden_lock_down.Blast'));
    it('weapon_power', () => fails(neg('ability_warden_lock_down', 'Shot', 'weapon_power', 2), 'ability_warden_lock_down.Shot'));
    it('a cooldown that scales with melee (no "shrinks only" reading)', () => {
      fails(mapAbility(data, 'ability_warden_crowd_control', (a) => {
        a.props.AbilityCooldown = { ...a.props.AbilityCooldown!, value: { base: 20, scales: [{ type: 'melee', coef: 0.1, multiply: false }] } };
      }), 'ability_warden_crowd_control.AbilityCooldown');
    });
    it('a hero heavy melee spirit scaling below 0 when a row reads heavy_melee', () => {
      const d = { ...data, heroes: data.heroes.map((h) => (h.key === SCALES_HERO ? { ...h, spiritScaling: { ...h.spiritScaling, heavyMelee: -0.1 } } : h)) } as Dataset;
      fails(d, 'heavyMelee');
    });
  });
});

describe('M56: ability modifiers (self buffs and enemy debuffs from abilities, valued at the best reachable tier)', () => {
  const data = withAbilityModifiers(ds);
  const FIRE_RATE = 'upgrade_rapid_rounds';
  const POOL = ['upgrade_improved_spirit', MYSTIC_VULN, CDR, HV_MAG, BOUNDLESS, FIRE_RATE];
  const specs: Array<[string, MeasureSpec]> = [
    ['weapon', { kind: 'weapon' }],
    ['combo', { kind: 'combo' }],
    ['fight 10 s, any', { kind: 'fight', windowSeconds: 10 }],
    ['fight 20 s, spirit', { kind: 'fight', windowSeconds: 20, damage: 'spirit' }],
    ['fight 10 s, gun', { kind: 'fight', windowSeconds: 10, damage: 'gun' }],
  ];
  const states: Array<[string, Record<string, boolean | number>, number]> = [
    ['defaults (buff on, 2 stacks, shred on), full health', {}, 100],
    ['buff off, 5 stacks, shred off, target at 50%', { [MOD_IDS.buffed]: false, [MOD_IDS.stacks]: 5, [MOD_IDS.shredOn]: false }, 50],
    ['0 stacks, target at 50%', { [MOD_IDS.stacks]: 0 }, 50],
  ];
  const at = (conditions: Record<string, boolean | number>, health: number): OptimiseRequest['settings'] => ({
    ...SETTINGS, conditions, target: { ...SETTINGS.target, currentHealthPct: health, spiritResistPct: 20, bulletResistPct: 10 },
  });
  const problemFor = (d: Dataset, spec: MeasureSpec, souls: number, settings: OptimiseRequest['settings'], hero = MODS_HERO): Problem => {
    const p0 = buildProblem(d, req({ heroKey: hero, souls, measure: spec, settings }));
    if ('status' in p0) throw new Error(p0.reason);
    return { ...p0, candidates: p0.candidates.filter((c) => POOL.includes(c.key)) };
  };
  /** Every feasible item set's exact value (exhaustive tiers, then minEhp), by sorted item list. */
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

  it('the synthetic dataset is valid data, and the modifiers change the numbers (so the checks below test them)', () => {
    expect(() => DatasetSchema.parse(data)).not.toThrow();
    const p = problemFor(data, { kind: 'combo' }, 9000, at({}, 100));
    const input = toInput(p, ['upgrade_improved_spirit'], [3, 3, 3, 3]);
    const plain = computeBuild(ds, input);
    const mod = computeBuild(data, input);
    expect(mod.stats.weapon_damage_pct.value).toBeCloseTo(plain.stats.weapon_damage_pct.value + 20, 9); // 12 + 8 at T2
    expect(mod.stats.fire_rate_pct.value).toBeCloseTo(plain.stats.fire_rate_pct.value + 8, 9); // 4 per stack × 2 stacks
    expect(mod.stats.spirit_power.value).toBeGreaterThan(plain.stats.spirit_power.value); // flat 25, then 6% (T3)
    expect(mod.summary.weaponSustainedDps).toBeGreaterThan(plain.summary.weaponSustainedDps);
    expect(mod.summary.fullComboDamage).toBeGreaterThan(plain.summary.fullComboDamage);
    // the stat line names the ability as its source
    expect(mod.stats.weapon_damage_pct.trace.some((t) => t.sourceKey === 'ability_incendiary_projectile')).toBe(true);
    // a locked ability gives nothing; below its tier a modifier gives nothing (self amp from T2 is inert in any case)
    const locked = computeBuild(data, toInput(p, ['upgrade_improved_spirit'], ['locked', 'locked', 'locked', 'locked']));
    expect(locked.stats.weapon_damage_pct.value).toBeCloseTo(plain.stats.weapon_damage_pct.value - 0, 9);
    const t0 = computeBuild(data, toInput(p, [], [0, 0, 0, 0]));
    expect(t0.stats.fire_rate_pct.value).toBe(0); // fire rate is from T1
    expect(t0.stats.weapon_damage_pct.value).toBe(12);
  });

  it('the ingredient vector takes the best tier each ability can reach, summed over the abilities (Lane: no tier 3; Early: tier 3)', () => {
    const sumOf = (prep: ReturnType<typeof prepareBound>, stat: string, kind = 'sum'): number => {
      const i = prep.ingredients.findIndex((g) => g.kind === kind && g.stat === stat && g.target === (stat.includes('shred') || stat === 'amp_additive' ? 'enemy' : 'self'));
      return prep.abilityVec.filter(([j]) => j === i).reduce((a, [, v]) => a + v, 0);
    };
    const lane = prepareBound(data, problemFor(data, { kind: 'combo' }, 3000, at({}, 50)));
    const early = prepareBound(data, problemFor(data, { kind: 'combo' }, 9000, at({}, 50)));
    expect(lane.reasons).toEqual([]);
    expect(sumOf(lane, 'spirit_power')).toBeCloseTo(15, 9); // the +10 is tier 3 (8 points), Lane has 3
    expect(sumOf(early, 'spirit_power')).toBeCloseTo(25, 9);
    expect(sumOf(lane, 'weapon_damage_pct')).toBeCloseTo(20, 9); // 12, +8 at T2 (3 points: 1 + 2)
    expect(sumOf(lane, 'fire_rate_pct')).toBeCloseTo(8, 9); // 4 × 2 stacks
    expect(sumOf(lane, 'ability_cooldown_pct')).toBeCloseTo(12, 9);
    expect(sumOf(lane, 'spirit_power_pct', 'log')).toBe(0); // from tier 3
    expect(sumOf(early, 'spirit_power_pct', 'log')).toBeCloseTo(Math.log(1.06), 9);
    expect(sumOf(lane, 'amp_additive')).toBeCloseTo(8, 9); // the target is at 50% (the context is on); T2 costs 1 + 2 = 3 points: Lane reaches it
  });

  it('the spirit power ceiling includes what the abilities give (flat 25 at tier 3, then 6%), and is at least every real build', { timeout: 300_000 }, () => {
    const p = problemFor(data, { kind: 'combo' }, 9000, at({}, 100));
    const empty: Problem = { ...p, candidates: [] };
    const prep = prepareBound(data, empty);
    const hero = data.heroes.find((h) => h.key === MODS_HERO)!;
    expect(prep.spiritCeiling).toBeCloseTo((hero.perBoon.spiritPower * p.boons + 25) * 1.06, 9);
    // the real maximum over the tier sets, with every spirit item, is below the ceiling of the problem that owns them
    const full = prepareBound(data, p);
    let real = 0;
    for (const abilities of p.tierSets) for (const items of [[], POOL]) real = Math.max(real, computeBuild(data, toInput(p, items.slice(0, 3), abilities)).stats.spirit_power.value);
    expect(full.spiritCeiling).toBeGreaterThanOrEqual(real);
    expect(real).toBeGreaterThan(0);
  });

  for (const [label, spec] of specs) {
    it(`bound >= brute force, ${label}: Lane and Early, ability toggles, stacks and target health varied`, { timeout: 600_000 }, () => {
      for (const souls of [3000, 9000]) {
        for (const [state, conditions, health] of states) {
          const p = problemFor(data, spec, souls, at(conditions, health));
          expect(p.candidates.length).toBeGreaterThanOrEqual(4);
          const prep = prepareBound(data, p);
          expect(prep.reasons).toEqual([]);
          const all = scores(data, p);
          for (const partial of [[], ['upgrade_improved_spirit'], [FIRE_RATE], [CDR, MYSTIC_VULN]]) {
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

  it('the per-node cooldown check includes the cooldown reduction the abilities give (a 100% reduction leaves no finite bound at the node)', () => {
    const d = mapAbility(data, 'ability_afterburn', (a) => { a.props.CdrPct = { ...a.props.CdrPct!, value: { base: 100, scales: [] } }; });
    const p = problemFor(d, { kind: 'combo' }, 9000, at({}, 100));
    const prep = prepareBound(d, p);
    expect(prep.ok).toBe(true); // the data preconditions hold; it is the node's ceilings that reach 100%
    expect(boundWith(prep, [], compatible(p, []))).toBe(Infinity);
    // with the ordinary 12% the same node has a finite bound
    const q = problemFor(data, { kind: 'combo' }, 9000, at({}, 100));
    expect(Number.isFinite(boundWith(prepareBound(data, q), [], compatible(q, [])))).toBe(true);
  });

  it('the weapon measure and the tangent bound alone: >= brute force with the ability modifiers in', { timeout: 300_000 }, () => {
    for (const souls of [3000, 9000]) {
      const p = problemFor(data, { kind: 'weapon' }, souls, at({}, 100));
      const prep = prepareBound(data, p);
      const all = scores(data, p);
      for (const partial of [[], [FIRE_RATE]]) {
        const truth = all.filter((e) => partial.every((k) => e.items.includes(k))).reduce((a, e) => Math.max(a, e.v), -Infinity);
        const B = p.req.souls - partial.reduce((a, k) => a + p.byKey[k]!.cost, 0);
        const K = p.slots - partial.length;
        const R = compatible(p, partial).filter((k) => p.byKey[k]!.cost <= B);
        const X = new Float64Array(prep.ingredients.length);
        for (const [i, v] of prep.abilityVec) X[i]! += v;
        for (const k of partial) for (const [i, v] of prep.vec.get(k) ?? []) X[i]! += v;
        prep.perIngr.forEach((g, i) => { X[i]! += lpKnapsack(g.byRatio, g.byValue, (k) => R.includes(k), B, K); });
        const rows = weaponRows(prep, X);
        expect(rows).not.toBeNull();
        atLeast(tangentBound(prep, rows!, partial, R, B, K, X), truth);
      }
    }
  });

  it('phase 2 proves the optimum with ability modifiers in the data (no node is wrongly pruned)', { timeout: 300_000 }, () => {
    for (const spec of [{ kind: 'weapon' }, { kind: 'combo' }, { kind: 'fight', windowSeconds: 10 }] as MeasureSpec[]) {
      const p = problemFor(data, spec, 9000, at({}, 100));
      const truth = scores(data, p).reduce((a, e) => Math.max(a, e.v), -Infinity);
      const res = phase2(data, p, { items: [], abilities: NONE, value: 0, ehp: 0 }, { deadlineMs: 120_000 });
      expect(res.proven).toBe(true);
      expect(res.best.value).toBeCloseTo(truth, 6);
    }
  });

  describe('M40.1: one failing case per precondition (the bound is +Infinity, nothing is proven)', () => {
    const fails = (d: Dataset, needle: string): void => {
      const p = problemFor(d, { kind: 'combo' }, 9000, at({}, 100));
      const prep = prepareBound(d, p);
      expect(prep.ok).toBe(false);
      expect(prep.reasons.join('\n')).toContain(needle);
      expect(boundWith(prep, [], compatible(p, []))).toBe(Infinity);
    };
    const withMod = (key: string, mod: Record<string, unknown>): Dataset => mapAbility(data, key, (a) => { a.modifiers = [...a.modifiers, mod as Ability['modifiers'][number]]; });
    const base = { condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, scope: 'all', target: 'self' };
    const setProp = (key: string, name: string, value: { base: number; scales: Array<{ type: string; coef: number; multiply: boolean }> }): Dataset =>
      mapAbility(data, key, (a) => { a.props[name] = { ...a.props[name]!, value: value as never }; });

    it('the dataset itself passes', () => {
      const prep = prepareBound(data, problemFor(data, { kind: 'combo' }, 9000, at({}, 100)));
      expect(prep.reasons).toEqual([]);
    });
    it('an ability extra cast (M31: a row, not a stat, which D+ would lose with the modifiers)', () => {
      fails(withMod('ability_afterburn', { ...base, id: 'xc', stat: 'weapon_damage_pct', value: { const: 0 }, extraCast: true }), 'ability_afterburn: an extra cast modifier');
    });
    it('a magazine-limited clip modifier (M35)', () => {
      fails(withMod('ability_afterburn', { ...base, id: 'mag', stat: 'clip_size_flat', value: { const: 4 }, magazineLimited: true }), 'ability_afterburn: a magazine-limited clip modifier');
    });
    it('a modifier value that scales with weapon damage, melee, duration, cooldown or charges (not affine in spirit power)', () => {
      for (const type of ['weapon_damage_increase', 'melee', 'weapon_power', 'duration', 'cooldown', 'max_charges']) {
        fails(setProp('ability_incendiary_projectile', 'BuffWeapon', { base: 12, scales: [{ type, coef: 0.5, multiply: false }] }), `ability_incendiary_projectile.BuffWeapon: modifier scale ${type}`);
      }
    });
    it('a modifier value that falls with spirit power (also through a negated ref)', () => {
      fails(setProp('ability_flame_dash', 'ShredPct', { base: 8, scales: [{ type: 'spirit', coef: -0.05, multiply: false }] }), 'ability_flame_dash.ShredPct: a modifier value falls as spirit power rises');
      const rising = setProp('ability_afterburn', 'CdrPct', { base: 12, scales: [{ type: 'spirit', coef: 0.1, multiply: false }] });
      fails(mapAbility(rising, 'ability_afterburn', (a) => { a.modifiers = [...a.modifiers, { ...base, id: 'neg', stat: 'spirit_power', value: { prop: 'CdrPct', negate: true } } as Ability['modifiers'][number]]; }), 'ability_afterburn.CdrPct: a modifier value falls as spirit power rises');
    });
    it('a product in a modifier value', () => {
      fails(withMod('ability_afterburn', { ...base, id: 'prod', stat: 'spirit_power', value: { product: [{ const: 2 }, { const: 3 }] } }), 'ability_afterburn: a product (M50) in an ability modifier (prod)');
    });
    it('a stack cap that scales (it feeds the spirit power ceiling)', () => {
      const d = mapAbility(data, 'ability_incendiary_projectile', (a) => {
        a.props.MaxStacks = prop('MaxStacks', 5, 0.01);
        a.conditions = a.conditions.map((c) => (c.kind === 'stacks' ? { ...c, max: { prop: 'MaxStacks' } } : c));
      });
      fails(d, 'ability_incendiary_projectile.MaxStacks: stack cap scale spirit');
    });
    it('a product in a modifier condition', () => {
      const d = mapAbility(data, 'ability_incendiary_projectile', (a) => {
        a.conditions = a.conditions.map((c) => (c.kind === 'stacks' ? { ...c, max: { product: [{ const: 5 }, { const: 1 }] } } : c));
      });
      fails(d, 'ability_incendiary_projectile: a product (M50) in an ability condition');
    });
    it('a context threshold that reads weapon figures', () => {
      const d = mapAbility(data, 'ability_fire_bomb', (a) => {
        a.props.Thr = { ...a.props.PctSp!, key: 'Thr', value: { base: 60, scales: [{ type: 'weapon_power', coef: 1, multiply: false }] } };
        a.conditions = a.conditions.map((c) => (c.kind === 'context' ? { ...c, threshold: { prop: 'Thr' } } : c));
      });
      fails(d, 'ability_fire_bomb.Thr: condition scale weapon_power');
    });
    it('a resist-ignore chance that scales with duration', () => {
      const d = mapAbility(withMod('ability_afterburn', { ...base, id: 'ric', stat: 'bullet_resist_shred', target: 'enemy', value: { const: 0 }, resistIgnoreChance: { prop: 'Chance' } }), 'ability_afterburn', (a) => {
        a.props.Chance = prop('Chance', 10);
        a.props.Chance!.value.scales = [{ type: 'duration', coef: 1, multiply: false }];
      });
      fails(d, 'ability_afterburn.Chance: modifier scale duration');
    });
    it('what is allowed: a negative base with a non-negative slope on a stat where dropping a penalty is safe, an inert marker scale', () => {
      let d = mapAbility(data, 'ability_afterburn', (a) => {
        a.props.Marker = { ...a.props.CdrPct!, key: 'Marker', value: { base: -3, scales: [{ type: 'healing', coef: 2, multiply: false }, { type: 'spirit', coef: 0.02, multiply: false }, { type: 'power_increase', coef: -0.1, multiply: false }] } };
        a.modifiers = [...a.modifiers, { ...base, id: 'ok', stat: 'weapon_damage_pct', value: { prop: 'Marker' } } as Ability['modifiers'][number]];
      });
      expect(prepareBound(d, problemFor(d, { kind: 'combo' }, 9000, at({}, 100))).reasons).toEqual([]);
      d = mapAbility(data, 'ability_afterburn', (a) => { a.props.Wp = prop('Wp', 5); a.props.Wp!.value.scales = [{ type: 'healing', coef: 1, multiply: false }]; a.modifiers = [...a.modifiers, { ...base, id: 'w', stat: 'weapon_damage_pct', value: { prop: 'Wp' } } as Ability['modifiers'][number]]; });
      expect(prepareBound(d, problemFor(d, { kind: 'combo' }, 9000, at({}, 100))).reasons).toEqual([]);
    });
  });

  // ───────── review fixes: penalties, enemy spirit damage reduction, weapon_power, mutation guards, more modifier fields ─────────
  describe('M40.1 (e): a penalty is dropped only where that is provably safe', () => {
    const baseM = { condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, scope: 'all', target: 'self' };
    const addMod = (d: Dataset, key: string, mod: Record<string, unknown>): Dataset => mapAbility(d, key, (a) => { a.modifiers = [...a.modifiers, { ...baseM, ...mod } as unknown as Ability['modifiers'][number]]; });
    const failsOn = (d: Dataset, hero: string, spec: MeasureSpec, souls: number, pool: string[], needle: string): void => {
      const p0 = buildProblem(d, req({ heroKey: hero, souls, measure: spec, settings: at({}, 100) }));
      if ('status' in p0) throw new Error(p0.reason);
      const p: Problem = { ...p0, candidates: p0.candidates.filter((c) => pool.includes(c.key)) };
      expect(p.candidates.length).toBeGreaterThan(0);
      const prep = prepareBound(d, p);
      expect(prep.ok).toBe(false);
      expect(prep.reasons.join('\n')).toContain(needle);
      expect(boundWith(prep, [], compatible(p, []))).toBe(Infinity);
    };
    const GUN10: MeasureSpec = { kind: 'fight', windowSeconds: 10, damage: 'gun' };

    it('C1: a fire rate penalty fails (Infernus, -30%, fight 10 s Gun: the old bound 818.56 was proven below the truth 921.77)', () => {
      const d = addMod(data, 'ability_incendiary_projectile', { id: 'slow', stat: 'fire_rate_pct', value: { const: -30 } });
      failsOn(d, MODS_HERO, GUN10, 9000, ['upgrade_crackshot', 'upgrade_siphon_bullets'], 'fire_rate_pct modifier (slow) can be below 0');
    });
    it('C1: a flat clip penalty fails (Atlas, a passive with -2 rounds, fight 10 s Gun)', () => {
      const d = mapAbility(ds, 'citadel_ability_passive_beefy', (a) => { a.modifiers = [{ ...baseM, id: 'small_mag', stat: 'clip_size_flat', value: { const: -2 } } as Ability['modifiers'][number]]; });
      failsOn(d, 'hero_atlas', GUN10, 1600, ['upgrade_high_velocity_mag', 'upgrade_rapid_rounds', 'upgrade_close_quarter_combat', 'upgrade_headshot_booster2'], 'clip_size_flat modifier (small_mag) can be below 0');
    });
    it('C1: a clip % penalty and a reload penalty fail; a penalty on an item fails too; a penalty whose condition is off does not count', () => {
      failsOn(addMod(data, 'ability_afterburn', { id: 'c', stat: 'clip_size_pct', value: { const: -10 } }), MODS_HERO, GUN10, 9000, ['upgrade_crackshot'], 'clip_size_pct modifier (c)');
      failsOn(addMod(data, 'ability_afterburn', { id: 'r', stat: 'reload_time_pct', value: { const: -20 } }), MODS_HERO, GUN10, 9000, ['upgrade_crackshot'], 'reload_time_pct modifier (r)');
      const item = mapItem(data, 'upgrade_crackshot', (i) => ({ ...i, modifiers: [...i.modifiers, { ...baseM, id: 'neg', stat: 'fire_rate_pct', value: { const: -5 } } as Dataset['items'][number]['modifiers'][number]] }));
      failsOn(item, MODS_HERO, GUN10, 9000, ['upgrade_crackshot'], 'upgrade_crackshot: a fire_rate_pct modifier (neg) can be below 0');
      const OFF = 'ability.ability_afterburn.slow_on';
      const off = mapAbility(addMod(data, 'ability_afterburn', { id: 'slow', stat: 'fire_rate_pct', value: { const: -30 }, condition: OFF }), 'ability_afterburn', (a) => {
        a.conditions = [{ kind: 'toggle', id: OFF, label: 'Slow on', default: false } as ConditionDef];
      });
      expect(() => DatasetSchema.parse(off)).not.toThrow();
      // a default-off toggle: never counted, so no penalty to fail on; switched on, it fails
      expect(prepareBound(off, problemFor(off, GUN10, 9000, at({}, 100))).reasons.join('\n')).not.toContain('slow');
      expect(prepareBound(off, problemFor(off, GUN10, 9000, at({ [OFF]: true }, 100))).reasons.join('\n')).toContain('fire_rate_pct modifier (slow)');
    });
    it('C1: a spirit power penalty fails on a hero whose clip scales with spirit power (Haze); N1 below fails it for every hero', () => {
      const haze = ds.abilities.find((a) => a.heroKey === 'hero_haze')!.key;
      failsOn(addMod(ds, haze, { id: 'sp_pen', stat: 'spirit_power', value: { const: -20 } }), 'hero_haze', GUN10, 9000, ['upgrade_crackshot'], 'spirit_power penalty (sp_pen)');
    });
    it('N1: a spirit power penalty fails for every hero, and a spirit-scaled clip with it is the counterexample (Atlas: clip 1 + 0.01 SP, spirit power -320)', () => {
      const d = mapAbility(ds, 'citadel_ability_passive_beefy', (a) => {
        a.props.Clip = prop('Clip', 1, 0.01);
        a.modifiers = [
          { ...baseM, id: 'clip', stat: 'clip_size_flat', value: { prop: 'Clip' } },
          { ...baseM, id: 'sp_pen', stat: 'spirit_power', value: { const: -320 } },
        ] as unknown as Ability['modifiers'];
      });
      failsOn(d, 'hero_atlas', GUN10, 1600, ['upgrade_high_velocity_mag', 'upgrade_rapid_rounds'], 'spirit_power penalty (sp_pen)');
      for (const stat of ['spirit_power', 'spirit_power_pct']) {
        const e = addMod(data, 'ability_afterburn', { id: 'pen', stat, value: { const: -100 } });
        failsOn(e, MODS_HERO, { kind: 'combo' }, 9000, [CDR], `${stat} penalty (pen)`);
      }
    });
    it('N2: the stat and value of a resist-ignore-chance modifier are read too (fire rate -30 with a 10% chance fails)', () => {
      const d = addMod(data, 'ability_afterburn', { id: 'ric_slow', stat: 'fire_rate_pct', target: 'enemy', value: { const: -30 }, resistIgnoreChance: { const: 10 } });
      // the engine applies a self fire rate; target 'self' is what it reads
      const self = addMod(data, 'ability_afterburn', { id: 'ric_slow', stat: 'fire_rate_pct', value: { const: -30 }, resistIgnoreChance: { const: 10 } });
      failsOn(self, MODS_HERO, GUN10, 9000, ['upgrade_crackshot', 'upgrade_siphon_bullets'], 'fire_rate_pct modifier (ric_slow) can be below 0');
      expect(prepareBound(d, problemFor(d, GUN10, 9000, at({}, 100))).ok).toBe(true); // an enemy fire rate is inert for your damage
    });
    it('N2: a +40% weapon damage on Armor Piercer\'s chance modifier counts (weapon measure, bound >= brute force)', { timeout: 120_000 }, () => {
      const AP = 'upgrade_aprounds';
      const d = mapItem(data, AP, (i) => ({ ...i, modifiers: i.modifiers.map((m) => (m.resistIgnoreChance !== undefined ? { ...m, stat: 'weapon_damage_pct', target: 'self', value: { const: 40 } } : m)) as typeof i.modifiers }));
      expect(d.items.find((i) => i.key === AP)!.modifiers.some((m) => m.resistIgnoreChance !== undefined && m.stat === 'weapon_damage_pct')).toBe(true);
      const p0 = buildProblem(d, req({ heroKey: MODS_HERO, souls: 9000, measure: { kind: 'weapon' }, settings: at({}, 100) }));
      if ('status' in p0) throw new Error(p0.reason);
      const p: Problem = { ...p0, candidates: p0.candidates.filter((c) => [AP, 'upgrade_crackshot', HV_MAG].includes(c.key)) };
      expect(p.candidates.length).toBe(3);
      const prep = prepareBound(d, p);
      expect(prep.reasons).toEqual([]);
      for (const partial of [[], [HV_MAG]]) atLeast(boundWith(prep, partial, compatible(p, partial)), truthOver(d, p, partial));
    });
    it('C2: a negative spirit damage reduction on the enemy fails (it raises the damage taken); a positive one is a penalty to you and is dropped', () => {
      const neg = addMod(data, 'ability_afterburn', { id: 'sdr', stat: 'spirit_damage_reduction', target: 'enemy', value: { const: -50 }, minTier: 2 });
      failsOn(neg, MODS_HERO, { kind: 'combo' }, 3200, ['upgrade_improved_spirit', TESLA], 'spirit_damage_reduction modifier (sdr) can be below 0');
      const pos = addMod(data, 'ability_afterburn', { id: 'sdr', stat: 'spirit_damage_reduction', target: 'enemy', value: { const: 30 } });
      expect(prepareBound(pos, problemFor(pos, { kind: 'combo' }, 3200, at({}, 100))).reasons).toEqual([]);
    });
    it('I1: a weapon_power scale fails whatever its coefficient (the engine replaces the base by B x burst)', () => {
      const d = mapAbility(data, 'ability_incendiary_projectile', (a) => { a.props.BuffWeapon = { ...a.props.BuffWeapon!, value: { base: 12, scales: [{ type: 'weapon_power', coef: 0, multiply: false }] } }; });
      failsOn(d, MODS_HERO, { kind: 'combo' }, 9000, [CDR], 'ability_incendiary_projectile.BuffWeapon: modifier scale weapon_power');
    });
    it('the stats whose penalty is dropped are sound: brute force with a penalty on each (weapon %, amp, cooldown, melee, crit, duration, positive spirit damage reduction)', { timeout: 300_000 }, () => {
      let d = data;
      for (const [stat, target, value] of [['weapon_damage_pct', 'self', -30], ['amp_additive', 'enemy', -20], ['ability_cooldown_pct', 'self', -15], ['melee_damage_pct', 'self', -10], ['crit_bonus_scale_pct', 'self', -20], ['ability_duration_pct', 'self', -20], ['spirit_damage_reduction', 'enemy', 25], ['item_cooldown_pct', 'self', -10]] as const) {
        d = addMod(d, 'ability_flame_dash', { id: `pen_${stat}`, stat, target, value: { const: value } });
      }
      for (const [, spec] of [specs[0]!, specs[1]!, specs[2]!, specs[3]!]) {
        const p = problemFor(d, spec, 3000, { ...at({}, 100), combat: { ...SETTINGS.combat, headshotRate: 0.3 } });
        const prep = prepareBound(d, p);
        expect(prep.reasons).toEqual([]);
        const all = scores(d, p);
        for (const partial of [[], ['upgrade_improved_spirit']]) {
          const truth = all.filter((e) => partial.every((k) => e.items.includes(k))).reduce((a, e) => Math.max(a, e.v), -Infinity);
          if (truth > -Infinity) atLeast(boundWith(prep, partial, compatible(p, partial)), truth);
        }
      }
    });
  });

  describe('mutation guards: each of these fails if the named part of the bound is broken', () => {
    const baseM = { condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, scope: 'all', target: 'self' };
    const addMod = (d: Dataset, key: string, mod: Record<string, unknown>): Dataset => mapAbility(d, key, (a) => { a.modifiers = [...a.modifiers, { ...baseM, ...mod } as unknown as Ability['modifiers'][number]]; });
    const check = (d: Dataset, spec: MeasureSpec, souls: number, settings: OptimiseRequest['settings'], partials: string[][] = [[], ['upgrade_improved_spirit']]): void => {
      const p = problemFor(d, spec, souls, settings);
      const prep = prepareBound(d, p);
      expect(prep.reasons).toEqual([]);
      const all = scores(d, p);
      for (const partial of partials) {
        const truth = all.filter((e) => partial.every((k) => e.items.includes(k))).reduce((a, e) => Math.max(a, e.v), -Infinity);
        if (truth === -Infinity) continue;
        const ub = boundWith(prep, partial, compatible(p, partial));
        expect(Number.isFinite(ub)).toBe(true);
        atLeast(ub, truth);
      }
    };
    it('D+ without the abilities\' modifiers: an ability giving 60% cooldown reduction, fight 30 s (the mutant read 1627.64 against 2141.02)', { timeout: 300_000 }, () => {
      const d = mapAbility(data, 'ability_afterburn', (a) => { a.props.CdrPct = { ...a.props.CdrPct!, value: { base: 60, scales: [] } }; a.modifiers = a.modifiers.map((m) => (m.id === 'cdr' ? { ...m, minTier: 0 } : m)); });
      for (const spec of [{ kind: 'fight', windowSeconds: 30, damage: 'spirit' }, { kind: 'fight', windowSeconds: 30 }] as MeasureSpec[]) check(d, spec, 9000, at({}, 100));
    });
    it('the maximum over the reachable tiers, not the highest tier: a buff that is better at tier 2 than at tier 3', { timeout: 300_000 }, () => {
      const d = mapAbility(data, 'ability_incendiary_projectile', (a) => {
        a.props.BuffWeapon = { ...a.props.BuffWeapon!, value: { base: 40, scales: [] } };
        a.upgrades[1]!.deltas.BuffWeapon = { op: 'add', value: 0, scales: [] };
        a.upgrades[2]!.deltas.BuffWeapon = { op: 'add', value: -38, scales: [] };
      });
      for (const spec of [{ kind: 'weapon' }, { kind: 'fight', windowSeconds: 10, damage: 'gun' }] as MeasureSpec[]) check(d, spec, 9000, at({}, 100));
    });
    it('the sum over abilities, not the maximum: two abilities give the same ingredient', { timeout: 300_000 }, () => {
      let d = mapAbility(data, 'ability_incendiary_projectile', (a) => { a.props.BuffWeapon = { ...a.props.BuffWeapon!, value: { base: 40, scales: [] } }; });
      d = addMod(d, 'ability_flame_dash', { id: 'also_weapon', stat: 'weapon_damage_pct', value: { const: 35 } });
      d = addMod(d, 'ability_fire_bomb', { id: 'also_weapon', stat: 'weapon_damage_pct', value: { const: 30 } });
      for (const spec of [{ kind: 'weapon' }, { kind: 'fight', windowSeconds: 10, damage: 'gun' }] as MeasureSpec[]) check(d, spec, 9000, at({}, 100));
      const prep = prepareBound(d, problemFor(d, { kind: 'weapon' }, 9000, at({}, 100)));
      const i = prep.ingredients.findIndex((g) => g.kind === 'sum' && g.stat === 'weapon_damage_pct' && g.target === 'self');
      expect(prep.abilityVec.filter(([j]) => j === i).reduce((a, [, v]) => a + v, 0)).toBeCloseTo(40 + 8 + 35 + 30, 9);
    });
    it('the ability ramp block: an ability row gated by a stored ramp (default 0 stacks) still counts in a fight', { timeout: 300_000 }, () => {
      const RAMP = 'ability.ability_fire_bomb.ramped';
      const d = mapAbility(data, 'ability_fire_bomb', (a) => {
        a.conditions = [...a.conditions, { kind: 'stacks', id: RAMP, label: 'Ramp', max: { const: 3 }, default: 0, ramp: { secondsToMax: { const: 4 }, cap: { const: 3 } } } as ConditionDef];
        a.damage = [...a.damage, { ...(a.damage[0] as object), id: 'ramped_row', label: 'Ramped row', condition: RAMP, amount: { const: 400 } } as DamageProfile];
      });
      expect(() => DatasetSchema.parse(d)).not.toThrow();
      const input = toInput(problemFor(d, { kind: 'fight', windowSeconds: 10 }, 9000, at({}, 100)), [], [3, 3, 3, 3]);
      expect(fightDamage(d, input, 10, 'any').total).toBeGreaterThan(fightDamage(data, input, 10, 'any').total); // the row counts in the real fight
      check(d, { kind: 'fight', windowSeconds: 10 }, 9000, at({}, 100));
      check(d, { kind: 'fight', windowSeconds: 10, damage: 'spirit' }, 3000, at({}, 100));
    });
    it('the stack cap check covers ramp.cap (the spirit power ceiling reads it)', () => {
      const d = mapAbility(data, 'ability_incendiary_projectile', (a) => {
        a.props.CapProp = prop('CapProp', 5, 0.01);
        a.conditions = a.conditions.map((c) => (c.kind === 'stacks' ? { ...c, ramp: { secondsToMax: { const: 4 }, cap: { prop: 'CapProp' } } } : c));
      });
      const p = problemFor(d, { kind: 'combo' }, 9000, at({}, 100));
      expect(prepareBound(d, p).reasons.join('\n')).toContain('ability_incendiary_projectile.CapProp: stack cap scale spirit');
    });
  });

  describe('more modifier fields: appliesTo, exceptUltimate, resistIgnoreChance, requires, a global condition, a threshold and a stack cap that change with tier', () => {
    const data2 = (() => {
      const baseM = { condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, scope: 'all', target: 'self' };
      const add = (d: Dataset, key: string, mod: Record<string, unknown>): Dataset => mapAbility(d, key, (a) => { a.modifiers = [...a.modifiers, { ...baseM, ...mod } as unknown as Ability['modifiers'][number]]; });
      let d = mapAbility(data, 'ability_incendiary_projectile', (a) => {
        a.props.Chance = prop('Chance', 20);
        a.props.MaxStacks = prop('MaxStacks', 3);
        a.upgrades[1]!.deltas.Chance = { op: 'add', value: 30, scales: [] };
        a.upgrades[1]!.deltas.MaxStacks = { op: 'add', value: 4, scales: [] };
        a.conditions = a.conditions.map((c) => (c.kind === 'stacks' ? { ...c, max: { prop: 'MaxStacks' } } : c));
      });
      d = add(d, 'ability_incendiary_projectile', { id: 'ric', stat: 'bullet_resist_shred', target: 'enemy', value: { const: 0 }, resistIgnoreChance: { prop: 'Chance' } });
      d = add(d, 'ability_flame_dash', { id: 'amp_ult', stat: 'amp_additive', target: 'enemy', value: { const: 15 }, appliesTo: { kind: 'ultimate' }, minTier: 1 });
      d = add(d, 'ability_afterburn', { id: 'cdr_not_ult', stat: 'ability_cooldown_pct', value: { const: 10 }, exceptUltimate: true });
      d = add(d, 'ability_afterburn', { id: 'parry_amp', stat: 'amp_multiplicative', target: 'enemy', value: { const: 10 }, condition: 'global.target_parried' });
      d = add(d, 'ability_afterburn', { id: 'icd', stat: 'item_cooldown_pct', value: { const: 5 }, requires: 'spirit_damage' });
      d = add(d, 'ability_afterburn', { id: 'hs_rate', stat: 'fire_rate_pct', value: { const: 6 }, requires: 'headshots' });
      d = mapAbility(d, 'ability_fire_bomb', (a) => {
        a.props.WeakPct = prop('WeakPct', 40);
        a.upgrades[2]!.deltas.WeakPct = { op: 'add', value: 40, scales: [] };
        a.conditions = a.conditions.map((c) => (c.kind === 'context' ? { ...c, threshold: { prop: 'WeakPct' } } : c));
      });
      return d;
    })();
    it('the synthetic data is valid and the fields change the numbers', () => {
      expect(() => DatasetSchema.parse(data2)).not.toThrow();
      const p = problemFor(data2, { kind: 'combo' }, 9000, at({ 'global.target_parried': true }, 50));
      const input = (abilities: Scored['abilities']) => ({ ...toInput(p, [], abilities), conditions: { 'global.target_parried': true, [MOD_IDS.stacks]: 7 } });
      const t3 = computeBuild(data2, input([3, 3, 3, 3]));
      const t1 = computeBuild(data2, input([1, 1, 1, 1]));
      expect(t3.stats.fire_rate_pct.value).toBeCloseTo(28, 9); // 4 per stack, 7 stacks (the cap is 7 from tier 2)
      expect(t1.stats.amp_multiplicative.value).toBeGreaterThan(0);
    });
    for (const [label, conditions, health, headshot] of [
      ['defaults', {}, 100, 0],
      ['parried, 7 stacks, target at 50%, headshots', { 'global.target_parried': true, [MOD_IDS.stacks]: 7 }, 50, 0.3],
    ] as const) {
      it(`bound >= brute force (${label}), weapon, combo and fight`, { timeout: 600_000 }, () => {
        for (const [, spec] of [specs[0]!, specs[1]!, specs[2]!, specs[4]!]) for (const souls of [3000, 9000]) {
          const p = problemFor(data2, spec, souls, { ...at(conditions, health), combat: { ...SETTINGS.combat, headshotRate: headshot } });
          const prep = prepareBound(data2, p);
          expect(prep.reasons).toEqual([]);
          const all = scores(data2, p);
          for (const partial of [[], ['upgrade_improved_spirit'], [FIRE_RATE]]) {
            const truth = all.filter((e) => partial.every((k) => e.items.includes(k))).reduce((a, e) => Math.max(a, e.v), -Infinity);
            if (truth === -Infinity) continue;
            const ub = boundWith(prep, partial, compatible(p, partial));
            expect(Number.isFinite(ub)).toBe(true);
            atLeast(ub, truth);
          }
        }
      });
    }
  });

  describe('minEhp: the truth is the best tier set that meets the floor (an ability that gives health or resist)', () => {
    it('bound >= brute force with a health floor between the tier sets\' health, combo and fight', { timeout: 300_000 }, () => {
      const d = mapAbility(data, 'ability_afterburn', (a) => {
        a.props.Hp = prop('Hp', 20);
        a.modifiers = [...a.modifiers, { id: 'hp', stat: 'max_health_pct', target: 'self', value: { prop: 'Hp' }, scope: 'all', condition: null, minTier: 1, citation: null, assumptions: [], approximate: false } as Ability['modifiers'][number]];
      });
      for (const spec of [{ kind: 'combo' }, { kind: 'fight', windowSeconds: 10 }] as MeasureSpec[]) {
        const p0 = problemFor(d, spec, 9000, at({}, 100));
        const bare = effectiveHp(d, toInput(p0, [], NONE), p0.req.bulletShare).ehp;
        const p: Problem = { ...p0, req: { ...p0.req, minEhp: Math.round(bare * 1.12) } };
        const prep = prepareBound(d, p);
        expect(prep.reasons).toEqual([]);
        const all = scores(d, p);
        expect(all.length).toBeGreaterThan(0);
        for (const partial of [[], ['upgrade_improved_spirit']]) {
          const truth = all.filter((e) => partial.every((k) => e.items.includes(k))).reduce((a, e) => Math.max(a, e.v), -Infinity);
          if (truth > -Infinity) atLeast(boundWith(prep, partial, compatible(p, partial)), truth);
        }
      }
    });
  });
});
