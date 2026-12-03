/**
 * Ability pass Stage 3, Task 3 (M58): an ability-owned `on_hit_proc` (bullet or headshot trigger) or `build_up` row counts exactly as
 * an item's does: the weapon measure, the combo, the fight (a rate row over firing seconds), the same delivery class (gun, M43).
 * A row gated by a timed condition (M57) counts its per-second figure × the steady share outside a fight, and in a fight only the
 * firing seconds inside the windows and outside a channel lock (M49).
 */
import { describe, expect, it } from 'vitest';
import type { BuildInputDraft, BuildType, Dataset, DamageProfile } from '@dbm/schema';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { computeBuild, fightDamage, measure } from '../src/index.ts';
import { build } from './helpers.ts';
import { COND, HPS, KEY, P, addItem, common, dagger, fireSec, instant, mod, proc, run, timedHaze } from './timed-helpers.ts';

const LOCKED = ['locked', 'locked', 'locked', 'locked'] as BuildInputDraft['abilities'];
const buildUp = (o: Record<string, unknown> = {}): DamageProfile => ({
  ...common, id: 'meter', kind: 'build_up', label: 'Meter', damageType: 'spirit', trigger: 'bullet', perHitPct: { const: 20 }, onTrigger: 'bite', ...o,
}) as DamageProfile;
const bite = (): DamageProfile => instant('bite', 40, { condition: null });
const rows = (kind: 'proc' | 'buildup'): DamageProfile[] => (kind === 'proc' ? [proc({ procChancePct: { const: 20 }, amount: { const: 30 } })] : [buildUp(), bite()]);

/** The same rows owned by Sleep Dagger (ability, tier 0) or by an item (the dagger left out). */
function owned(by: 'ability' | 'item', damage: DamageProfile[]): { ds: Dataset; input: BuildInputDraft } {
  if (by === 'ability') return { ds: timedHaze({ damage }), input: build('hero_haze', { abilities: dagger }) };
  const ds = timedHaze({});
  addItem(ds, 'upgrade_proc_item', { damage });
  return { ds, input: build('hero_haze', { abilities: LOCKED, items: ['upgrade_proc_item'] }) };
}

describe('an ability-owned bullet row equals the same row owned by an item (M58)', () => {
  for (const kind of ['proc', 'buildup'] as const) {
    const a = owned('ability', rows(kind));
    const i = owned('item', rows(kind));
    it(`${kind}: weapon measure, procDps and the row's own figures`, () => {
      const ra = computeBuild(a.ds, a.input);
      const ri = computeBuild(i.ds, i.input);
      expect(ra.summary.procSustainedDps).toBeGreaterThan(0);
      expect(ra.summary.procDps).toBeCloseTo(ri.summary.procDps, 9);
      expect(ra.summary.procSustainedDps).toBeCloseTo(ri.summary.procSustainedDps, 9);
      expect(measure(a.ds, a.input, { kind: 'weapon' })).toBeCloseTo(measure(i.ds, i.input, { kind: 'weapon' }), 9);
    });
    it(`${kind}: combo`, () => {
      const ca = measure(a.ds, a.input, { kind: 'combo' });
      const ci = measure(i.ds, i.input, { kind: 'combo' });
      expect(ca).toBeCloseTo(ci, 9);
      // a proc adds its hit once (M15); a build-up adds nothing; the build-up's triggered row is counted through it, not on its own
      expect(ca).toBeCloseTo(kind === 'proc' ? 30 : 0, 9);
    });
    for (const type of ['any', 'gun', 'spirit'] as BuildType[]) {
      it(`${kind}: fight 10 s, ${type}`, () => {
        const fa = fightDamage(a.ds, a.input, 10, type);
        const fi = fightDamage(i.ds, i.input, 10, type);
        expect(fa.total).toBeCloseTo(fi.total, 9);
        expect(fa.gun).toBeCloseTo(fi.gun, 9);
        expect(fa.spirit).toBeCloseTo(fi.spirit, 9);
        // the delivery class an item's bullet proc has: gun, whatever the damage type; so a Spirit build counts none of it
        expect(fa.gun).toBeGreaterThan(0);
        expect(fa.abilities).toBe(0);
      });
    }
  }
  it('the proc counts the weapon\'s firing seconds: hits per second × chance × hit, over the firing seconds of 10 s', () => {
    const a = owned('ability', rows('proc'));
    const f = fightDamage(a.ds, a.input, 10, 'any');
    expect(f.bySource[`${KEY}.proc`]).toBeCloseTo(fireSec(10) * HPS * 0.2 * 30, 9);
  });
  it('a headshot-triggered ability proc fires on the headshot share of the bullets', () => {
    const ds = timedHaze({ damage: [proc({ trigger: 'headshot', procChancePct: { const: 100 } })] });
    const r = computeBuild(ds, build('hero_haze', { abilities: dagger, combat: { headshotRate: 0.25 } }));
    expect(r.sources.find((s) => s.id === `${KEY}.proc`)!.perSecond).toBeCloseTo(HPS * 0.25 * 10, 9);
  });
  it('a nested row of an ability proc counts through the proc (once per proc), not as a cast of its own', () => {
    const ds = timedHaze({ damage: [proc({ onTrigger: ['bite'], procChancePct: { const: 50 } }), bite()] });
    const r = computeBuild(ds, build('hero_haze', { abilities: dagger }));
    expect(r.summary.fullComboDamage).toBeCloseTo(10 + 40, 9); // the hit and its nested row, each once
    expect(r.summary.procSustainedDps).toBeCloseTo(HPS * 0.5 * (10 + 40), 6); // a proc's sustained figure is its while-firing rate (M15)
  });
  it('an extra cast does not repeat the bullet row (it is not a cast)', () => {
    const ds = timedHaze({ cooldown: 10, damage: [instant('hit', 100), proc({ amount: { const: 7 } })] });
    addItem(ds, 'upgrade_refresh', { modifiers: [{ id: 'x', stat: 'weapon_damage_pct', target: 'self', value: { const: 0 }, scope: 'all', condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, extraCast: true } as never] });
    const without = computeBuild(ds, build('hero_haze', { abilities: dagger })).summary.fullComboDamage;
    const withExtra = computeBuild(ds, build('hero_haze', { abilities: dagger, items: ['upgrade_refresh'] })).summary.fullComboDamage;
    expect(without).toBeCloseTo(100 + 7, 9);
    expect(withExtra - without).toBeCloseTo(100, 9);
  });
});

describe('tier gating of an ability-owned bullet row', () => {
  it('minTier 2: the row is absent at tiers 0 and 1, present at 2; a locked ability has none', () => {
    const ds = timedHaze({ damage: [proc({ minTier: 2 })] });
    const at = (t: 0 | 1 | 2 | 3 | 'locked') => computeBuild(ds, build('hero_haze', { abilities: [t, 'locked', 'locked', 'locked'] })).summary.procSustainedDps;
    expect(at(0)).toBe(0);
    expect(at(1)).toBe(0);
    expect(at(2)).toBeGreaterThan(0);
    expect(at(3)).toBe(at(2));
    expect(at('locked')).toBe(0);
  });
});

describe('a bullet row gated by a timed condition (M57 + M58)', () => {
  const timedProc = (o: Record<string, unknown> = {}) => proc({ condition: COND, ...o });
  it('weapon measure and procDps: the while-up per-second figure × the steady share min(1, lasts / cooldown)', () => {
    const ds = timedHaze({ cooldown: 8, lasts: 3, damage: [timedProc()] });
    const un = timedHaze({ cooldown: 8, lasts: 3, damage: [proc()] });
    const r = computeBuild(ds, build('hero_haze', { abilities: dagger }));
    const u = computeBuild(un, build('hero_haze', { abilities: dagger }));
    expect(r.summary.procDps).toBeCloseTo(u.summary.procDps * 0.375, 9);
    expect(r.summary.procSustainedDps).toBeCloseTo(u.summary.procSustainedDps * 0.375, 9);
    expect(measure(ds, build('hero_haze', { abilities: dagger }), { kind: 'weapon' })).toBeCloseTo(measure(un, build('hero_haze', { abilities: dagger }), { kind: 'weapon' }) - u.summary.procSustainedDps * 0.625, 9);
    const row = r.sources.find((s) => s.id === `${KEY}.proc`)!;
    expect(row.trace.some((t) => /M57/.test(t.label) && /0\.375/.test(t.label))).toBe(true);
  });
  it('the combo counts one hit, as for any bullet proc: the share is for a rate, not a count', () => {
    const ds = timedHaze({ cooldown: 8, lasts: 3, damage: [timedProc()] });
    expect(measure(ds, build('hero_haze', { abilities: dagger }), { kind: 'combo' })).toBeCloseTo(10, 9);
  });
  it('the timed condition off: no row, nothing counted', () => {
    const ds = timedHaze({ cooldown: 8, lasts: 3, damage: [timedProc()] });
    const input = build('hero_haze', { abilities: dagger, conditions: { [COND]: false } });
    expect(computeBuild(ds, input).summary.procSustainedDps).toBe(0);
    expect(fightDamage(ds, input, 10, 'any').total).toBeCloseTo(fightDamage(timedHaze({}), input, 10, 'any').total, 9);
  });
  it('fight: only the firing seconds inside the windows [0, 3) and [8, 10) count (cd 8, lasts 3), not the share × all firing seconds', () => {
    const ds = timedHaze({ cooldown: 8, lasts: 3, damage: [timedProc()] });
    const f = fightDamage(ds, build('hero_haze', { abilities: dagger }), 10, 'any');
    const inWindows = fireSec(3) + (fireSec(10) - fireSec(8));
    expect(f.bySource[`${KEY}.proc`]).toBeCloseTo(inWindows * HPS * 10, 9);
    expect(f.gun).toBeCloseTo(f.bySource.weapon! + f.bySource[`${KEY}.proc`]!, 9);
  });
  it('fight: windows of back-to-back casts that overlap count once (cd 2, lasts 5 tile [0, 10))', () => {
    const ds = timedHaze({ cooldown: 2, lasts: 5, damage: [timedProc()] });
    const f = fightDamage(ds, build('hero_haze', { abilities: dagger }), 10, 'any');
    expect(f.bySource[`${KEY}.proc`]).toBeCloseTo(fireSec(10) * HPS * 10, 9);
  });
  it('fight: no firing seconds inside a channel lock count (Smoke Bomb channels [0, 1) while the windows are [0, 3) and [8, 10))', () => {
    const ds = timedHaze({ cooldown: 8, lasts: 3, damage: [timedProc()] });
    const smoke = ds.abilities[1]!;
    smoke.props = { AbilityCooldown: P('AbilityCooldown', 20), AbilityChannelTime: P('AbilityChannelTime', 1) };
    smoke.damage = [{ ...common, kind: 'dot', id: 'beam', label: 'Beam', damageType: 'spirit', dps: { const: 1e6 }, duration: { prop: 'AbilityChannelTime' }, tickInterval: null, channel: true } as DamageProfile];
    smoke.modelStatus = 'curated';
    const f = fightDamage(ds, build('hero_haze', { abilities: [0, 0, 'locked', 'locked'] }), 10, 'any');
    // the firing clock pauses during [0, 1): the weapon fires from t = 1, so in [0, 3) there are 2 firing seconds
    const fireAt = (t: number): number => fireSec(t - Math.min(t, 1));
    const expected = (fireAt(3) - fireAt(0)) + (fireAt(10) - fireAt(8));
    expect(f.bySource[`${KEY}.proc`]).toBeCloseTo(expected * HPS * 10, 9);
    expect(f.bySource.weapon).toBeCloseTo(fireAt(10) * HPS * 5.26, 6);
  });
  it('a timed build-up row counts like a timed proc: windows in a fight, the steady share outside', () => {
    const ds = timedHaze({ cooldown: 8, lasts: 3, damage: [buildUp({ condition: COND }), bite()] });
    const un = timedHaze({ cooldown: 8, lasts: 3, damage: [buildUp(), bite()] });
    const r = computeBuild(ds, build('hero_haze', { abilities: dagger }));
    const u = computeBuild(un, build('hero_haze', { abilities: dagger }));
    expect(r.summary.procSustainedDps).toBeCloseTo(u.summary.procSustainedDps * 0.375, 9);
    const f = fightDamage(ds, build('hero_haze', { abilities: dagger }), 10, 'any');
    const fu = fightDamage(un, build('hero_haze', { abilities: dagger }), 10, 'any');
    const share = (fireSec(3) + (fireSec(10) - fireSec(8))) / fireSec(10);
    expect(f.bySource[`${KEY}.meter`]).toBeCloseTo(fu.bySource[`${KEY}.meter`]! * share, 9);
  });
  it('a timed modifier and a timed bullet row on one ability both use their own share (steady in the stat panel, windows in a fight)', () => {
    const ds = timedHaze({ cooldown: 8, lasts: 3, modifiers: [mod('b', 'weapon_damage_pct', 20)], damage: [timedProc({ amount: { const: 10 } })] });
    const f = fightDamage(ds, build('hero_haze', { abilities: dagger }), 10, 'any');
    // weapon: × (1 + 20% × 0.5); the proc: the firing seconds in the windows (its damage is spirit, so weapon % does not touch it)
    const plainWeapon = fightDamage(timedHaze({}), build('hero_haze', { abilities: LOCKED }), 10, 'any').bySource.weapon!;
    expect(f.bySource.weapon).toBeCloseTo(plainWeapon * 1.1, 9);
    expect(f.bySource[`${KEY}.proc`]).toBeCloseTo((fireSec(3) + fireSec(10) - fireSec(8)) * HPS * 10, 9);
  });
});

describe('an untouched build is unchanged (no timed condition, no ability bullet row)', () => {
  it('the fixture with its original abilities gives the same fight and report as before this change would', () => {
    const ds = makeFixture();
    const f = fightDamage(ds, build('hero_haze', { abilities: [0, 0, 0, 0] }), 10);
    expect(f.abilities + f.gun + 0 * f.spirit).toBeCloseTo(f.total, 9);
    expect(run(ds).summary.procDps).toBe(0);
  });
});

describe('a row fired through a bullet row is never a cast, whatever the state of its parent (review C2)', () => {
  const weaponOnly = (ds: Dataset, o: Partial<BuildInputDraft> = {}) => fightDamage(ds, build('hero_haze', { abilities: dagger, ...o }), 10, 'any');
  it('a timed build-up switched off: its triggered row adds nothing (switching a buff off cannot add ability damage)', () => {
    const ds = timedHaze({ cooldown: 8, lasts: 3, damage: [buildUp({ condition: COND }), bite()] });
    const off = weaponOnly(ds, { conditions: { [COND]: false } });
    const none = weaponOnly(timedHaze({ cooldown: 8, lasts: 3 }));
    expect(off.total).toBeCloseTo(none.total, 9);
    expect(off.bySource[`${KEY}.bite`] ?? 0).toBe(0);
    expect(weaponOnly(ds).total).toBeGreaterThan(off.total);
  });
  it('a proc from tier 1 with a nested row at tier 0: at tier 0 the nested row is not cast', () => {
    const ds = timedHaze({ cooldown: 8, damage: [proc({ minTier: 1, onTrigger: ['bite'] }), bite()] });
    expect(weaponOnly(ds).total).toBeCloseTo(weaponOnly(timedHaze({ cooldown: 8 })).total, 9);
    expect(computeBuild(ds, build('hero_haze', { abilities: dagger })).summary.fullComboDamage).toBe(0);
  });
});
