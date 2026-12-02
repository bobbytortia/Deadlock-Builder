/**
 * M42 (A134): time in ground effects. Hand-computed cases on the Haze fixture
 * (5.26 per bullet, 9.5238 rounds/s, clip 25, reload 2.35 s, no falloff at 0 m, no resist).
 */
import { describe, expect, it } from 'vitest';
import type { ConditionDef, Dataset, DamageProfile, Item, Modifier } from '@dbm/schema';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { computeBuild, fightDamage, measure } from '../src/index.ts';
import { build, hasDataset, loadDataset } from './helpers.ts';

const locked = ['locked', 'locked', 'locked', 'locked'] as const;
const P = (key: string, base: number, scales: Array<{ type: 'spirit'; coef: number }> = []) => ({
  key, unit: 'flat' as const, label: null, cardType: null, conditional: false,
  value: { base, scales: scales.map((s) => ({ ...s, multiply: false })) },
});
const common = {
  condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
  falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
};
function withItem(key: string, o: Partial<Item>): Dataset {
  const ds = makeFixture();
  ds.items.push({
    id: 2000000000 + ds.items.length, key, name: key, slot: 'weapon', tier: 1, cost: 500, activation: 'active', components: [],
    isImbue: false, image: null, description: null, sections: [], props: {}, modifiers: [], damage: [], conditions: [],
    modelStatus: 'curated', modelNotes: null, ...o,
  } as Item);
  return ds;
}
const run = (ds: Dataset, key: string, groundStaySeconds?: number) =>
  computeBuild(ds, build('hero_haze', {
    abilities: [...locked], items: [key],
    ...(groundStaySeconds === undefined ? {} : { combat: { groundStaySeconds } }),
  }));
const src = (r: ReturnType<typeof computeBuild>, id: string) => r.sources.find((s) => s.id === id)!;

/**
 * Alchemical Fire with the data values (data/dataset.json, upgrade_thermal_detonator) at the item's own +10 SP:
 * DPS 45 + 0.2 × 10 = 47, DPSIncrease 7 + 0.04 × 10 = 7.4, DPSMax 95 + 0.4 × 10 = 99, AbilityDuration 5, TickRate 0.5, cooldown 30.
 * Full duration (M24, W-E9): 10 ticks, 47, 54.4, 61.8, 69.2, 76.6, 84, 91.4, 98.8, 99, 99 -> Σ 781.2 × 0.5 = 390.6.
 */
function fire(zone: boolean): Dataset {
  const sp = (key: string, base: number, coef: number) => P(key, base, [{ type: 'spirit', coef }]);
  return withItem('upgrade_af', {
    props: {
      AbilityCooldown: P('AbilityCooldown', 30), AbilityDuration: P('AbilityDuration', 5), TickRate: P('TickRate', 0.5),
      DPS: sp('DPS', 45, 0.2), DPSIncrease: sp('DPSIncrease', 7, 0.04), DPSMax: sp('DPSMax', 95, 0.4), SpiritPower: P('SpiritPower', 10),
    },
    modifiers: [{ id: 'sp', stat: 'spirit_power', target: 'self', value: { prop: 'SpiritPower' }, scope: 'all', condition: null, minTier: 0, citation: null, assumptions: [], approximate: false }],
    damage: [{
      ...common, kind: 'dot', id: 'flask', label: 'Flask', damageType: 'spirit', assumptions: ['A29'], approximate: true,
      dps: { prop: 'DPS' }, duration: { prop: 'AbilityDuration' }, tickInterval: { prop: 'TickRate' },
      ramp: { increasePerTick: { prop: 'DPSIncrease' }, cap: { prop: 'DPSMax' } },
      ...(zone ? { zone: true as const } : {}),
    }],
  });
}

describe('M42 zone profiles: only the ticks in the first min(duration, stay) seconds', () => {
  it('W-G1 Alchemical Fire at the default 1.5 s: ticks at 0, 0.5, 1, 1.5 -> (47 + 54.4 + 61.8 + 69.2) × 0.5 = 116.2', () => {
    const r = run(fire(true), 'upgrade_af');
    expect(r.stats.spirit_power.value).toBe(10);
    const s = src(r, 'upgrade_af.flask');
    expect(s.perUse).toBeCloseTo(116.2, 9);
    expect(s.hitsPerUse).toBe(4);
    // per second while active is unchanged (390.6 / 5); sustained follows the per-use damage (A13)
    expect(s.perSecond).toBeCloseTo(390.6 / 5, 9);
    expect(s.sustainedPerSecond).toBeCloseTo(116.2 / 30, 9);
    expect(s.durationSeconds).toBe(5);
    expect(s.assumptions).toContain('A134');
    expect(s.assumptions).toContain('A29');
    expect(s.trace.some((t) => t.assumption === 'A134')).toBe(true);
    expect(r.summary.fullComboDamage).toBeCloseTo(116.2, 9);
    // the same with the default stated
    expect(src(run(fire(true), 'upgrade_af', 1.5), 'upgrade_af.flask').perUse).toBe(s.perUse);
    // today's full-duration number for comparison
    expect(src(run(fire(false), 'upgrade_af', 1.5), 'upgrade_af.flask').perUse).toBeCloseTo(390.6, 9);
  });
  it('W-G2 a stay at or above the duration gives exactly the full-duration number', () => {
    const full = src(run(fire(false), 'upgrade_af'), 'upgrade_af.flask');
    for (const stay of [5, 7.5, 30]) {
      const s = src(run(fire(true), 'upgrade_af', stay), 'upgrade_af.flask');
      expect(s.perUse).toBe(full.perUse);
      expect(s.hitsPerUse).toBe(10);
      expect(s.sustainedPerSecond).toBe(full.sustainedPerSecond);
    }
  });
  it('W-G3 a stay of 0 s counts the contact tick only: 47 × 0.5 = 23.5', () => {
    const s = src(run(fire(true), 'upgrade_af', 0), 'upgrade_af.flask');
    expect(s.perUse).toBeCloseTo(23.5, 9);
    expect(s.hitsPerUse).toBe(1);
  });
  it('W-G4 a stay of 1.2 s: ticks at 0, 0.5, 1 (floor(1.2 / 0.5) + 1 = 3) -> (47 + 54.4 + 61.8) × 0.5 = 81.6', () => {
    expect(src(run(fire(true), 'upgrade_af', 1.2), 'upgrade_af.flask').perUse).toBeCloseTo(81.6, 9);
  });
  it('W-G5 a DoT without zone is unchanged by the stay', () => {
    expect(src(run(fire(false), 'upgrade_af', 0), 'upgrade_af.flask').perUse).toBeCloseTo(390.6, 9);
    const plain = withItem('upgrade_burn', {
      props: { AbilityCooldown: P('AbilityCooldown', 30) },
      damage: [{ ...common, kind: 'dot', id: 'd', label: 'd', damageType: 'spirit', dps: { const: 10 }, duration: { const: 5 }, tickInterval: { const: 0.5 } }],
    });
    for (const stay of [0, 1.5, 30]) expect(src(run(plain, 'upgrade_burn', stay), 'upgrade_burn.d').perUse).toBeCloseTo(50, 9);
  });
  it('W-G6 zone DoT without a ramp, a continuous one, and a pulse', () => {
    const mk = (p: DamageProfile) => withItem('upgrade_z', { props: { AbilityCooldown: P('AbilityCooldown', 30) }, damage: [p] });
    // 10 dps, 0.5 s ticks, 5 s: min(10, floor(1.5 / 0.5) + 1) = 4 ticks × 5 = 20; per second stays 10
    const ticked = src(run(mk({ ...common, kind: 'dot', id: 'd', label: 'd', damageType: 'spirit', dps: { const: 10 }, duration: { const: 5 }, tickInterval: { const: 0.5 }, zone: true }), 'upgrade_z'), 'upgrade_z.d');
    expect(ticked.perUse).toBeCloseTo(20, 9);
    expect(ticked.hitsPerUse).toBe(4);
    expect(ticked.perSecond).toBeCloseTo(10, 9);
    // continuous: 10 × min(5, 1.5) = 15; at 0 s nothing
    const cont = (stay: number) => src(run(mk({ ...common, kind: 'dot', id: 'd', label: 'd', damageType: 'spirit', dps: { const: 10 }, duration: { const: 5 }, tickInterval: null, zone: true }), 'upgrade_z', stay), 'upgrade_z.d');
    expect(cont(1.5).perUse).toBeCloseTo(15, 9);
    expect(cont(0).perUse).toBe(0);
    expect(cont(30).perUse).toBeCloseTo(50, 9);
    // pulse 30 every 1 s for 5 s: min(5, floor(1.5 / 1) + 1) = 2 pulses = 60; per second stays 30
    const pulse = src(run(mk({ ...common, kind: 'pulse', id: 'p', label: 'p', damageType: 'spirit', perPulse: { const: 30 }, interval: { const: 1 }, duration: { const: 5 }, zone: true }), 'upgrade_z'), 'upgrade_z.p');
    expect(pulse.perUse).toBeCloseTo(60, 9);
    expect(pulse.hitsPerUse).toBe(2);
    expect(pulse.perSecond).toBeCloseTo(30, 9);
    // a pulse with no duration (M30) is not a ground area: unchanged
    const endless = src(run(mk({ ...common, kind: 'pulse', id: 'p', label: 'p', damageType: 'spirit', perPulse: { const: 30 }, interval: { const: 1 }, duration: null, zone: true }), 'upgrade_z', 0), 'upgrade_z.p');
    expect(endless.perUse).toBeCloseTo(30, 9);
    expect(endless.perSecond).toBeCloseTo(30, 9);
  });
});

// Haze fixture weapon in a 10 s fight (M38): mag 1 fires 0..2.625, reload to 4.975, mag 2 fires to 7.600, reload to 9.950,
// mag 3 fires 0.05 s: 5.3 s of fire.
const HPS = 9.5238;
const HAZE_DPS = 5.26 * HPS;
const ZONE = 'item.upgrade_zone.in_area';

/**
 * An item with a zone toggle (default on) that shreds 20% bullet resist (vs 0 resist: damage taken × 1.2), a zone DoT (10 dps,
 * 0.5 s ticks, 5 s) and a bullet proc of 1 per bullet (shred applies to it too).
 */
function zoneItem(cooldown: number, opts: { proc?: boolean } = {}): Dataset {
  const toggle: ConditionDef = { kind: 'toggle', id: ZONE, label: 'Target stands in the area', default: true, zone: true };
  const shred: Modifier = { id: 'shred', stat: 'bullet_resist_shred', target: 'enemy', value: { const: 20 }, scope: 'weapon', condition: ZONE, minTier: 0, citation: null, assumptions: [], approximate: false };
  const damage: DamageProfile[] = [{ ...common, kind: 'dot', id: 'area', label: 'Area', damageType: 'spirit', dps: { const: 10 }, duration: { const: 5 }, tickInterval: { const: 0.5 }, zone: true }];
  if (opts.proc) damage.push({ ...common, kind: 'on_hit_proc', id: 'zap', label: 'Zap', damageType: 'bullet', trigger: 'bullet', amount: { const: 1 }, procChancePct: null, cooldown: null, extraTargets: null });
  return withItem('upgrade_zone', { props: { AbilityCooldown: P('AbilityCooldown', cooldown) }, conditions: [toggle], modifiers: [shred], damage });
}
const fight = (ds: Dataset, o: { stay?: number; on?: boolean } = {}, T = 10) =>
  fightDamage(ds, build('hero_haze', {
    abilities: [...locked], items: ['upgrade_zone'],
    ...(o.stay === undefined ? {} : { combat: { groundStaySeconds: o.stay } }),
    ...(o.on === undefined ? {} : { conditions: { [ZONE]: o.on } }),
  }), T);

describe('M42 zone conditions in the fight measure', () => {
  it('W-G7 one cast in a 10 s window: on for the 1.5 s covered, off for the rest', () => {
    // cast at t = 0 (cooldown 30): covered [0, 1.5). Fire seconds in it 1.5 (mag 1 runs to 2.625), outside 5.3 − 1.5 = 3.8.
    // weapon = 5.26 × 9.5238 × (1.2 × 1.5 + 1 × 3.8) = 50.0952 × 5.6 = 280.533
    // proc = 9.5238 × 1 × (1.2 × 1.5 + 3.8) = 53.333; area = 4 ticks × 0.5 × 10 = 20 (cast at 0, all before T)
    const r = fight(zoneItem(30, { proc: true }));
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * 5.6, 6);
    expect(r.bySource['upgrade_zone.zap']).toBeCloseTo(HPS * 5.6, 6);
    expect(r.bySource['upgrade_zone.area']).toBeCloseTo(20, 9);
    expect(r.total).toBeCloseTo(HAZE_DPS * 5.6 + HPS * 5.6 + 20, 6);
    // the default (no stay given) is 1.5 s
    expect(fight(zoneItem(30, { proc: true }), { stay: 1.5 }).total).toBe(r.total);
  });
  it('W-G8 the toggle off: no blending, the weapon is the plain 5.3 s of fire', () => {
    const r = fight(zoneItem(30, { proc: true }), { on: false });
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * 5.3, 6);
    expect(r.bySource['upgrade_zone.zap']).toBeCloseTo(HPS * 5.3, 6);
    expect(r.bySource['upgrade_zone.area']).toBeCloseTo(20, 9); // the area's own damage has no condition
  });
  it('W-G9 other measures keep the toggle as set (they are not over time)', () => {
    const ds = zoneItem(30);
    const input = build('hero_haze', { abilities: [...locked], items: ['upgrade_zone'] });
    const r = computeBuild(ds, input);
    expect(r.sources[0]!.perHit.final / r.sources[0]!.perHit.afterAmps).toBeCloseTo(1.2, 9);
    expect(measure(ds, input, { kind: 'weapon' })).toBeCloseTo(HAZE_DPS * 1.2 * (25 / HPS) / (25 / HPS + 2.35), 6);
  });
  it('W-G10 a stay of 10 s covers the whole 5 s duration: [0, 5)', () => {
    // fire in [0, 5): 2.625 + (5 − 4.975) = 2.65; outside 2.65. weapon = 50.0952 × (1.2 × 2.65 + 2.65); area = 10 ticks × 5 = 50
    const r = fight(zoneItem(30), { stay: 10 });
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * (1.2 * 2.65 + 2.65), 6);
    expect(r.bySource['upgrade_zone.area']).toBeCloseTo(50, 9);
  });
  it('W-G11 two casts (cooldown 6): covered [0, 1.5) and [6, 7.5)', () => {
    // mag 2 fires 4.975..7.600, so [6, 7.5) is all fire: covered fire 3.0, outside 2.3. weapon = 50.0952 × (1.2 × 3 + 2.3)
    // area: casts at 0 and 6, 20 each = 40
    const r = fight(zoneItem(6));
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * (1.2 * 3 + 2.3), 6);
    expect(r.bySource['upgrade_zone.area']).toBeCloseTo(40, 9);
  });
  it('W-G12 overlapping casts merge (cooldown 1): covered [0, 10) once, never more than the toggle on throughout', () => {
    // casts at 0..9, each [t, t + 1.5): the union is [0, 10.5) clipped to [0, 10). weapon = 50.0952 × 1.2 × 5.3
    // area: casts at 0..8 add 20 each (180); the cast at 9 has 1 s of its 1.5 s left: 20 × 1/1.5 = 13.333. Total 193.333
    const r = fight(zoneItem(1));
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * 1.2 * 5.3, 6);
    expect(r.bySource['upgrade_zone.area']).toBeCloseTo(180 + 20 / 1.5, 6);
  });
  it('W-G13 a stay of 0 s: the toggle is on for no time and the area deals its contact tick (5)', () => {
    const r = fight(zoneItem(30), { stay: 0 });
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * 5.3, 6);
    expect(r.bySource['upgrade_zone.area']).toBeCloseTo(5, 9);
  });
  it('W-G14 a zone DoT cast near the end of the window: its covered ticks land before T', () => {
    // cooldown 9.5: casts at 0 and 9.5; the second has 0.5 s of its 1.5 s left: 20 × 0.5 / 1.5 = 6.667. Total 26.667
    expect(fight(zoneItem(9.5)).bySource['upgrade_zone.area']).toBeCloseTo(20 + 20 / 3, 6);
  });
  it('the split never exceeds the toggle on throughout, and never falls below off throughout', () => {
    for (const cd of [1, 3, 6, 9.5, 30]) {
      for (const stay of [0, 0.5, 1.5, 4, 10]) {
        for (const T of [3, 7, 10, 20]) {
          const ds = zoneItem(cd, { proc: true });
          const split = fight(ds, { stay }, T).total;
          const off = fight(ds, { stay, on: false }, T).total;
          // the toggle on for the whole fight: the same build with the area covering everything
          const allOn = fight(ds, { stay: 30 }, T).total - fight(ds, { stay: 30 }, T).bySource['upgrade_zone.area']! + fight(ds, { stay }, T).bySource['upgrade_zone.area']!;
          expect(split).toBeGreaterThanOrEqual(off - 1e-9);
          if (cd <= 5) expect(split).toBeLessThanOrEqual(allOn + 1e-9);
        }
      }
    }
  });
});

describe.skipIf(!hasDataset)('M42 on the live dataset: Alchemical Fire', () => {
  const ds = loadDataset();
  it('the flask and its toggle are zone effects; at the default 1.5 s the flask deals 116.2 at its own +10 SP', () => {
    const item = ds.items.find((i) => i.key === 'upgrade_thermal_detonator')!;
    expect(item.damage.find((p) => p.id === 'flask')).toMatchObject({ zone: true });
    expect(item.conditions.find((c) => c.id === 'item.upgrade_thermal_detonator.flask_active')).toMatchObject({ zone: true });
    const at = (stay?: number) => src(run(ds, 'upgrade_thermal_detonator', stay), 'upgrade_thermal_detonator.flask');
    expect(at().perUse).toBeCloseTo(116.2, 6);
    expect(at(30).perUse).toBeCloseTo(390.6, 6);
  });
});
