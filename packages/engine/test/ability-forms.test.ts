/**
 * Ability pass Stage 2, Task 2: products (M50), percent bonuses and health scaling (M51), percent-of-health hits and executes
 * (M52). Hand-computed on the Haze fixture with Sleep Dagger replaced by synthetic rows. Spirit power comes from the what-if
 * extra (0 boons, no items): SP = 50. Target: 2500 max health, no resist, no amps unless stated.
 */
import { describe, expect, it } from 'vitest';
import type { BuildInputDraft, ConditionDef, Dataset, DamageProfile, DamageSourceResult } from '@dbm/schema';
import { Dataset as DatasetSchema } from '@dbm/schema';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { computeBuild, fightDamage } from '../src/index.ts';
import { build } from './helpers.ts';

const KEY = 'ability_sleep_dagger';
const flat = (key: string, base: number, spirit?: number) => ({
  key, unit: 'flat' as const, label: null, cardType: null, conditional: false,
  value: { base, scales: spirit === undefined ? [] : [{ type: 'spirit' as const, coef: spirit, multiply: false }] },
});
const common = {
  condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
  falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
};
const LOW = `ability.${KEY}.low_health`;
const EXEC = `ability.${KEY}.execute`;
const conds: ConditionDef[] = [
  { kind: 'context', id: LOW, label: 'Target at or below 50% health', source: 'targetHealthPct', op: 'lte', threshold: { const: 50 } },
  { kind: 'context', id: EXEC, label: 'Target at or below the execute threshold', source: 'targetHealthPct', op: 'lte', threshold: { prop: 'ExecuteThreshold' } },
  { kind: 'toggle', id: `ability.${KEY}.empowered`, label: 'Empowered', default: false },
];

/**
 * Sleep Dagger with these props: Damage 40 + 1 × SP (90 at SP 50), Bullets 3 (+1 at T1), BonusPct 25, SmallPct 10,
 * MaxDamage 200, FromPct 80, ToPct 20, HealthPct 10, ExecuteThreshold 15, PctPerSec 2, Duration 5, AbilityCooldown 10.
 */
function withRows(rows: DamageProfile[]): Dataset {
  const ds = makeFixture();
  const a = ds.abilities[0]!;
  a.props = Object.fromEntries([
    flat('Damage', 40, 1), flat('Bullets', 3), flat('BonusPct', 25), flat('SmallPct', 10), flat('MaxDamage', 200),
    flat('FromPct', 80), flat('ToPct', 20), flat('HealthPct', 10), flat('ExecuteThreshold', 15), flat('PctPerSec', 2),
    flat('Duration', 5), flat('AbilityCooldown', 10),
  ].map((p) => [p.key, p]));
  a.upgrades = [
    { tier: 1, cost: 1, deltas: { Bullets: { op: 'add', value: 1, scales: [] } }, description: null },
    { tier: 2, cost: 2, deltas: {}, description: null },
    { tier: 3, cost: 5, deltas: {}, description: null },
  ];
  a.modifiers = [];
  a.conditions = conds;
  a.damage = rows;
  return DatasetSchema.parse(ds); // the forms pass the Dataset checks on an ability
}
const hit = (o: Record<string, unknown>): DamageProfile =>
  ({ ...common, kind: 'instant', id: 'hit', label: 'Hit', damageType: 'spirit', amount: { prop: 'Damage' }, hits: { const: 1 }, ...o }) as DamageProfile;

function rowOf(ds: Dataset, o: Partial<BuildInputDraft> & { tier?: 0 | 1 | 2 | 3; health?: number; spiritResist?: number } = {}, id = 'hit'): DamageSourceResult | undefined {
  const { tier = 0, health = 100, spiritResist = 0, ...rest } = o;
  const r = computeBuild(ds, build('hero_haze', {
    abilities: [tier, 'locked', 'locked', 'locked'],
    extra: { spiritPower: 50, weaponDamagePct: 0, fireRatePct: 0 },
    target: { maxHealth: 2500, currentHealthPct: health, bulletResistPct: 0, spiritResistPct: spiritResist, meleeResistPct: 0, critReductionPct: 0 },
    ...rest,
  }));
  expect(r.stats.spirit_power.value).toBe(50);
  return r.sources.find((s) => s.id === `${KEY}.${id}`);
}
const must = (r: DamageSourceResult | undefined): DamageSourceResult => {
  expect(r).toBeDefined();
  return r!;
};

describe('M50 product', () => {
  const ds = withRows([hit({ amount: { product: [{ prop: 'Damage' }, { prop: 'Bullets' }] } })]);
  it('multiplies the resolved factors, spirit scaling on one: (40 + 1 × 50) × 3 = 270', () => {
    const r = must(rowOf(ds));
    expect(r.perHit.raw).toBeCloseTo(270, 9);
    expect(r.perUse).toBeCloseTo(270, 9);
    expect(r.approximate).toBe(false);
  });
  it('then mitigates as any amount: 30% spirit resist gives 270 × 0.7 = 189', () => {
    expect(must(rowOf(ds, { spiritResist: 30 })).perUse).toBeCloseTo(189, 9);
  });
  it('the trace shows each factor; an upgraded factor (T1 Bullets 4, A6) joins the union: 90 × 4 = 360', () => {
    const r0 = must(rowOf(ds));
    const labels = r0.trace.map((s) => s.label).join('\n');
    expect(labels).toMatch(/ability_sleep_dagger\.Damage/);
    expect(labels).toMatch(/ability_sleep_dagger\.Bullets/);
    expect(r0.trace.some((s) => s.op === 'mul' && s.operand === 3 && s.citation !== null)).toBe(true);
    const r1 = must(rowOf(ds, { tier: 1 }));
    expect(r1.perUse).toBeCloseTo(360, 9);
    expect(r1.assumptions).toContain('A6');
  });
  it('a const factor: Damage × 2 = 180', () => {
    const d2 = withRows([hit({ amount: { product: [{ prop: 'Damage' }, { const: 2 }] } })]);
    expect(must(rowOf(d2)).perUse).toBeCloseTo(180, 9);
  });
});

describe('M51 percent bonuses (multipliers)', () => {
  const gated = withRows([hit({ multipliers: [{ pct: { prop: 'BonusPct' }, condition: LOW, minTier: 0 }] })]);
  it('a context-gated bonus is off at the default 100% health: 90', () => {
    expect(must(rowOf(gated)).perUse).toBeCloseTo(90, 9);
  });
  it('and on at 20% health: 90 × 1.25 = 112.5, before resist: × 0.7 = 78.75 at 30% spirit resist', () => {
    const r = must(rowOf(gated, { health: 20 }));
    expect(r.perHit.raw).toBeCloseTo(112.5, 9);
    expect(r.perUse).toBeCloseTo(112.5, 9);
    expect(r.trace.some((s) => s.op === 'mul' && Math.abs(s.operand - 1.25) < 1e-12)).toBe(true);
    expect(must(rowOf(gated, { health: 20, spiritResist: 30 })).perUse).toBeCloseTo(78.75, 9);
  });
  it('a minTier 3 bonus is off at tier 2 (90) and on at tier 3 (112.5)', () => {
    const ds = withRows([hit({ multipliers: [{ pct: { prop: 'BonusPct' }, condition: null, minTier: 3 }] })]);
    expect(must(rowOf(ds, { tier: 2 })).perUse).toBeCloseTo(90, 9);
    expect(must(rowOf(ds, { tier: 3 })).perUse).toBeCloseTo(112.5, 9);
  });
  it('a toggle-gated bonus follows the toggle; active entries multiply together: 90 × 1.25 × 1.1 = 123.75', () => {
    const ds = withRows([hit({ multipliers: [
      { pct: { prop: 'BonusPct' }, condition: null, minTier: 0 },
      { pct: { prop: 'SmallPct' }, condition: `ability.${KEY}.empowered`, minTier: 0 },
    ] })]);
    expect(must(rowOf(ds)).perUse).toBeCloseTo(112.5, 9);
    expect(must(rowOf(ds, { conditions: { [`ability.${KEY}.empowered`]: true } })).perUse).toBeCloseTo(123.75, 9);
  });
  it('on a dot it multiplies the dps: 90 × 1.25 = 112.5 per second, continuous over 5 s = 562.5', () => {
    const ds = withRows([{ ...common, kind: 'dot', id: 'dot', label: 'Burn', damageType: 'spirit', dps: { prop: 'Damage' }, duration: { prop: 'Duration' }, tickInterval: null, multipliers: [{ pct: { prop: 'BonusPct' }, condition: null, minTier: 0 }] } as DamageProfile]);
    const r = must(rowOf(ds, {}, 'dot'));
    expect(r.perSecond).toBeCloseTo(112.5, 9);
    expect(r.perUse).toBeCloseTo(562.5, 9);
  });
  it('on a pulse it multiplies the per-pulse amount: 90 × 1.25 every 1 s for 5 s = 562.5', () => {
    const ds = withRows([{ ...common, kind: 'pulse', id: 'pulse', label: 'Pulse', damageType: 'spirit', perPulse: { prop: 'Damage' }, interval: { const: 1 }, duration: { prop: 'Duration' }, multipliers: [{ pct: { prop: 'BonusPct' }, condition: null, minTier: 0 }] } as DamageProfile]);
    expect(must(rowOf(ds, {}, 'pulse')).perUse).toBeCloseTo(562.5, 9);
  });
  it('on a percent_health row it multiplies the rate: 2% × 1.25 of 2500 = 62.5 per second, × 5 s = 312.5', () => {
    const ds = withRows([{ ...common, kind: 'percent_health', id: 'ph', label: 'Bleed', damageType: 'spirit', percentPerSecond: { prop: 'PctPerSec' }, of: 'max', duration: { prop: 'Duration' }, tickInterval: null, multipliers: [{ pct: { prop: 'BonusPct' }, condition: null, minTier: 0 }] } as DamageProfile]);
    const r = must(rowOf(ds, {}, 'ph'));
    expect(r.perSecond).toBeCloseTo(62.5, 9);
    expect(r.perUse).toBeCloseTo(312.5, 9);
  });
  it('on an ability_damage proc it multiplies the amount: 90 × 1.25 = 112.5', () => {
    const ds = withRows([{ ...common, kind: 'on_hit_proc', id: 'proc', label: 'Proc', damageType: 'spirit', trigger: 'ability_damage', amount: { prop: 'Damage' }, procChancePct: null, cooldown: null, extraTargets: null, multipliers: [{ pct: { prop: 'BonusPct' }, condition: null, minTier: 0 }] } as DamageProfile]);
    expect(must(rowOf(ds, {}, 'proc')).perHit.final).toBeCloseTo(112.5, 9);
  });
  it('on a ramping dot (M24) the dps, the increase and the cap are each scaled: +100% doubles every tick, past the cap too', () => {
    // 10 dps, +5 per tick, cap 30, 1 s ticks for 7 s (floor(7 / 1) = 7 ticks, A5): 10 + 15 + 20 + 25 + 30 + 30 + 30 = 160;
    // +100%: 20 + 30 + 40 + 50 + 60 + 60 + 60 = 320 (cap 60)
    const ramp = (bonus: boolean) => withRows([{ ...common, kind: 'dot', id: 'dot', label: 'Burn', damageType: 'spirit', dps: { const: 10 }, duration: { const: 7 }, tickInterval: { const: 1 }, ramp: { increasePerTick: { const: 5 }, cap: { const: 30 } }, ...(bonus ? { multipliers: [{ pct: { const: 100 }, condition: null, minTier: 0 }] } : {}) } as DamageProfile]);
    const plain = must(rowOf(ramp(false), {}, 'dot')).perUse!;
    const boosted = must(rowOf(ramp(true), {}, 'dot')).perUse!;
    expect(plain).toBeCloseTo(160, 9);
    expect(boosted).toBeCloseTo(320, 9); // an unscaled cap would give 20 + 30 × 6 = 200, an unscaled increase 20 + 25 + … + 50 = 245
  });
  it('on a compounding percent-of-current-health row (M25) the rate is scaled inside the exponent: 2500 × (1 − 0.975^5)', () => {
    const bleed = withRows([{ ...common, kind: 'percent_health', id: 'ph', label: 'Bleed', damageType: 'spirit', percentPerSecond: { prop: 'PctPerSec' }, of: 'current', compounding: true, duration: { prop: 'Duration' }, tickInterval: { const: 1 }, multipliers: [{ pct: { prop: 'BonusPct' }, condition: null, minTier: 0 }] } as DamageProfile]);
    // 2% × 1.25 = 2.5% of the health left per second, 5 s (M25; no resist, f = 1)
    expect(must(rowOf(bleed, {}, 'ph')).perUse).toBeCloseTo(2500 * (1 - 0.975 ** 5), 9);
  });
  it('in the fight a bonus gated by a zone toggle (M42) counts only while the target stays: 20 × 1.5 + 10 × 3.5 = 65', () => {
    // a 10 dps continuous dot for 5 s, cooldown 100, +100% while in the area; default stay 1.5 s
    const ds = makeFixture();
    const a = ds.abilities[0]!;
    a.props = { AbilityCooldown: flat('AbilityCooldown', 100), Dps: flat('Dps', 10), Dur: flat('Dur', 5) };
    a.modifiers = [];
    a.conditions = [{ kind: 'toggle', id: `ability.${KEY}.in_area`, label: 'In the area', default: true, zone: true }];
    a.damage = [{ ...common, kind: 'dot', id: 'd', label: 'Dot', damageType: 'spirit', dps: { prop: 'Dps' }, duration: { prop: 'Dur' }, tickInterval: null, multipliers: [{ pct: { const: 100 }, condition: `ability.${KEY}.in_area`, minTier: 0 }] } as DamageProfile];
    const f = fightDamage(DatasetSchema.parse(ds), build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] }), 10, 'spirit');
    expect(f.bySource[`${KEY}.d`]).toBeCloseTo(65, 9);
  });
});

describe('M51 health scaling', () => {
  // amount 90 at ≥ 80% health, MaxDamage 200 at ≤ 20%, linear between
  const ds = withRows([hit({ healthScaling: { maxAmount: { prop: 'MaxDamage' }, fromPct: { prop: 'FromPct' }, toPct: { prop: 'ToPct' } } })]);
  it('at 100% health: the amount, 90', () => {
    expect(must(rowOf(ds)).perUse).toBeCloseTo(90, 9);
  });
  it('at the midpoint (50%): 90 + (200 − 90) × (80 − 50) / (80 − 20) = 145', () => {
    expect(must(rowOf(ds, { health: 50 })).perUse).toBeCloseTo(145, 9);
  });
  it('exactly at fromPct (80%): the amount, 90; exactly at toPct (20%): maxAmount, 200', () => {
    expect(must(rowOf(ds, { health: 80 })).perUse).toBeCloseTo(90, 9);
    expect(must(rowOf(ds, { health: 20 })).perUse).toBeCloseTo(200, 9);
  });
  it('below toPct (10%): maxAmount, 200; a percent bonus applies after it: 200 × 1.25 = 250', () => {
    expect(must(rowOf(ds, { health: 10 })).perUse).toBeCloseTo(200, 9);
    const d2 = withRows([hit({ healthScaling: { maxAmount: { prop: 'MaxDamage' }, fromPct: { prop: 'FromPct' }, toPct: { prop: 'ToPct' } }, multipliers: [{ pct: { prop: 'BonusPct' }, condition: null, minTier: 0 }] })]);
    expect(must(rowOf(d2, { health: 10 })).perUse).toBeCloseTo(250, 9);
  });
});

describe('M52 percent-of-health hits and executes', () => {
  it('max: 10% of 2500 = 250 per hit, 2 hits; 30% spirit resist: 175 per hit, 350 per use', () => {
    const ds = withRows([hit({ amount: { const: 0 }, hits: { const: 2 }, amountPctOfHealth: { percent: { prop: 'HealthPct' }, of: 'max' } })]);
    const r = must(rowOf(ds, { spiritResist: 30 }));
    expect(r.perHit.raw).toBeCloseTo(250, 9);
    expect(r.perHit.final).toBeCloseTo(175, 9);
    expect(r.perUse).toBeCloseTo(350, 9);
  });
  it('current at 40% health: 10% of 1000 = 100; 30% spirit resist: 70', () => {
    const ds = withRows([hit({ amount: { const: 0 }, amountPctOfHealth: { percent: { prop: 'HealthPct' }, of: 'current' } })]);
    expect(must(rowOf(ds, { health: 40, spiritResist: 30 })).perUse).toBeCloseTo(70, 9);
  });
  it('missing (S10) at 40% health: 10% of (2500 − 1000) = 150; 30% spirit resist: 105; at full health: 0', () => {
    const ds = withRows([hit({ amount: { const: 0 }, amountPctOfHealth: { percent: { prop: 'HealthPct' }, of: 'missing' } })]);
    const r = must(rowOf(ds, { health: 40, spiritResist: 30 }));
    expect(r.perHit.raw).toBeCloseTo(150, 9);
    expect(r.perUse).toBeCloseTo(105, 9);
    expect(must(rowOf(ds, { health: 100 })).perUse).toBeCloseTo(0, 9);
    expect(must(rowOf(ds, { health: 0 })).perUse).toBeCloseTo(250, 9); // all of it missing: 10% of 2500
  });
  it('amps apply as on a percent_health row: parried (+25% multiplicative) 250 × 1.25 = 312.5', () => {
    const ds = withRows([hit({ amount: { const: 0 }, amountPctOfHealth: { percent: { prop: 'HealthPct' }, of: 'max' } })]);
    expect(must(rowOf(ds, { conditions: { 'global.target_parried': true } })).perUse).toBeCloseTo(312.5, 9);
  });
  describe('execute pattern', () => {
    const exec = hit({
      id: 'execute', label: 'Execute', damageType: 'pure', amount: { const: 0 }, ignoresResist: true, ignoresAmps: true,
      amountPctOfHealth: { percent: { const: 100 }, of: 'current' }, condition: EXEC,
    });
    const ds = withRows([hit({}), exec]);
    it('is off at the default 100% target health (no row, combo unchanged)', () => {
      expect(rowOf(ds, {}, 'execute')).toBeUndefined();
      const base = withRows([hit({})]);
      const draft = build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'], extra: { spiritPower: 50, weaponDamagePct: 0, fireRatePct: 0 } });
      expect(computeBuild(ds, draft).summary.fullComboDamage).toBeCloseTo(computeBuild(base, draft).summary.fullComboDamage, 9);
    });
    it('is off at 20% (above the 15% threshold)', () => {
      expect(rowOf(ds, { health: 20 }, 'execute')).toBeUndefined();
    });
    it('at 10% it deals the current health, 250, once per cast, whatever the resist and amps', () => {
      const r = must(rowOf(ds, { health: 10, spiritResist: 30, conditions: { 'global.target_parried': true } }, 'execute'));
      expect(r.perHit.final).toBeCloseTo(250, 9);
      expect(r.hitsPerUse).toBe(1);
      expect(r.perUse).toBeCloseTo(250, 9);
    });
  });
});

describe('regression: rows with none of the forms are unchanged', () => {
  it('the fixture Sleep Dagger still deals 65 + 2.2 × 50 = 175', () => {
    const r = computeBuild(makeFixture(), build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'], extra: { spiritPower: 50, weaponDamagePct: 0, fireRatePct: 0 } }));
    expect(r.sources.find((s) => s.id === 'ability_sleep_dagger.hit')!.perUse).toBeCloseTo(175, 9);
  });
});
