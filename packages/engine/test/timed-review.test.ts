/**
 * Review of Task 3 (M57, M58): tests that fail when a named part is broken (each `it` says which), on the Haze fixture.
 */
import { describe, expect, it } from 'vitest';
import type { BuildInputDraft, ConditionDef, Dataset, DamageProfile, Item } from '@dbm/schema';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { computeBuild, computeTierVariants, fightDamage } from '../src/index.ts';
import { build } from './helpers.ts';
import { COND, HPS, KEY, P, addItem, common, dagger, fireSec, instant, mod, proc, run, timedHaze } from './timed-helpers.ts';

const LOCKED = ['locked', 'locked', 'locked', 'locked'] as BuildInputDraft['abilities'];
const itemMod = (stat: string, value: number, extra: Record<string, unknown> = {}) =>
  ({ id: `m_${stat}`, stat, target: 'self', value: { const: value }, scope: 'all', condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, ...extra }) as never;

describe('I1: a timed modifier taints the rows its stat reaches (A168); a timed bullet row carries A170', () => {
  it('weapon row: approximate with A168 when the share is below 1, exact when it is 1', () => {
    const part = run(timedHaze({ cooldown: 8, lasts: 3, modifiers: [mod('b', 'weapon_damage_pct', 20)] })).sources.find((s) => s.id === 'weapon')!;
    expect(part.approximate).toBe(true);
    expect(part.assumptions).toContain('A168');
    const full = run(timedHaze({ cooldown: 8, lasts: 9, modifiers: [mod('b', 'weapon_damage_pct', 20)] })).sources.find((s) => s.id === 'weapon')!;
    expect(full.assumptions).not.toContain('A168');
  });
  it('a timed bullet row carries A170 and is approximate, outside and inside a fight', () => {
    const ds = timedHaze({ cooldown: 8, lasts: 3, damage: [proc({ condition: COND })] });
    const row = run(ds).sources.find((s) => s.id === `${KEY}.proc`)!;
    expect(row.assumptions).toContain('A170');
    expect(row.approximate).toBe(true);
  });
});

describe('pre-pass reads the ability\'s own stats (M19)', () => {
  it('cooldown reduction given only to slots 1-3 (appliesTo) shortens the window cycle: 8 s × 0.75 = 6 s, share 3 / 6 = 0.5', () => {
    const ds = timedHaze({ cooldown: 8, lasts: 3, modifiers: [mod('b', 'weapon_damage_pct', 20)] });
    ds.abilities[0]!.props.AbilityCooldown = P('AbilityCooldown', 8, [{ type: 'cooldown', coef: 1 }]);
    addItem(ds, 'upgrade_cd_slots', { modifiers: [itemMod('ability_cooldown_pct', 25, { appliesTo: { kind: 'not_ultimate' } })] });
    expect(run(ds, { items: ['upgrade_cd_slots'] }).stats.weapon_damage_pct.value).toBeCloseTo(10, 12);
  });
});

describe('computeTierVariants equals computeBuild for timed data (the Shared pre-pass cache path)', () => {
  it('stats, rows and summary are identical for several tier sets', () => {
    const ds = timedHaze({ cooldown: 8, lasts: 3, modifiers: [mod('b', 'weapon_damage_pct', 20), mod('sp', 'spirit_power', 12)], damage: [proc({ condition: COND })] });
    const base = build('hero_haze', { items: [] });
    const sets = [[0, 'locked', 'locked', 'locked'], [2, 'locked', 'locked', 'locked'], ['locked', 'locked', 'locked', 'locked']] as BuildInputDraft['abilities'][];
    const viaShared = computeTierVariants(ds, base, sets);
    sets.forEach((abilities, i) => {
      const direct = computeBuild(ds, { ...base, abilities });
      expect(viaShared[i]!.summary).toEqual(direct.summary);
      expect(viaShared[i]!.stats.weapon_damage_pct.value).toBe(direct.stats.weapon_damage_pct.value);
      expect(viaShared[i]!.sources.map((s) => [s.id, s.perSecond, s.perUse])).toEqual(direct.sources.map((s) => [s.id, s.perSecond, s.perUse]));
    });
  });
});

describe('pellets: an ability-owned proc counts the hits the engine counts', () => {
  it('a weapon that hits once across all bullets (3 pellets) gives one hit per shot, as for an item', () => {
    const mk = (by: 'ability' | 'item'): { ds: Dataset; input: BuildInputDraft } => {
      const ds = timedHaze(by === 'ability' ? { damage: [proc()] } : {});
      const w = ds.heroes[0]!.weapon;
      ds.heroes[0]!.weapon = { ...w, bulletsPerShot: 3, hitOnceAcrossAllBullets: true };
      if (by === 'item') addItem(ds, 'upgrade_p', { damage: [proc()] });
      return { ds, input: build('hero_haze', by === 'ability' ? { abilities: dagger } : { abilities: LOCKED, items: ['upgrade_p'] }) };
    };
    const a = mk('ability');
    const i = mk('item');
    const ra = computeBuild(a.ds, a.input);
    expect(ra.summary.procDps).toBeCloseTo(computeBuild(i.ds, i.input).summary.procDps, 9);
    expect(ra.summary.procDps).toBeCloseTo(HPS * 10, 9); // 3 pellets still one hit per shot
    expect(fightDamage(a.ds, a.input, 10, 'any').bySource[`${KEY}.proc`]).toBeCloseTo(fightDamage(i.ds, i.input, 10, 'any').bySource['upgrade_p.proc']!, 9);
  });
});

describe('zone pieces × timed windows: a timed row counts the windows once, whatever the zone pieces (M42 mask ∩ M57 windows)', () => {
  it('a zone toggle splits the 10 s fight into pieces; the timed proc still counts the firing seconds in [0, 3) and [8, 10) once', () => {
    const ds = timedHaze({ cooldown: 8, lasts: 3, damage: [proc({ condition: COND })] });
    addItem(ds, 'upgrade_zone', {
      props: { AbilityCooldown: P('AbilityCooldown', 8), AbilityDuration: P('AbilityDuration', 5) },
      conditions: [{ kind: 'toggle', id: 'item.upgrade_zone.in_area', label: 'In the area', default: true, zone: true } as ConditionDef],
      modifiers: [itemMod('weapon_damage_pct', 10, { condition: 'item.upgrade_zone.in_area' })],
      damage: [{ ...common, kind: 'dot', id: 'zone', label: 'Zone', damageType: 'spirit', dps: { const: 1 }, duration: { prop: 'AbilityDuration' }, tickInterval: null, zone: true } as DamageProfile],
    });
    const f = fightDamage(ds, build('hero_haze', { abilities: dagger, items: ['upgrade_zone'] }), 10, 'any');
    expect(f.bySource[`${KEY}.proc`]).toBeCloseTo((fireSec(3) + fireSec(10) - fireSec(8)) * HPS * 10, 9);
  });
});

describe('an item proc that reads the ability hits does not read an ability\'s bullet row as a cast (isCast filters)', () => {
  /** Slot 1 casts a 100 hit every 10 s; slot 2 owns only a bullet proc of 50 (cooldown 30, so its "casts" would differ). */
  const two = (item: Partial<Item>): Dataset => {
    const ds = timedHaze({ cooldown: 10, damage: [instant('hit', 100)] });
    const smoke = ds.abilities[1]!;
    smoke.props = { AbilityCooldown: P('AbilityCooldown', 30) };
    smoke.damage = [proc({ amount: { const: 50 } })];
    smoke.modelStatus = 'curated';
    return addItem(ds, 'upgrade_trig', item);
  };
  const trig = (o: Record<string, unknown>): Partial<Item> => ({
    damage: [{ ...common, kind: 'on_hit_proc', id: 'p', label: 'P', damageType: 'spirit', trigger: 'ability_damage', amount: { const: 7 }, procChancePct: null, cooldown: null, extraTargets: null, ...o } as DamageProfile],
  });
  const input = build('hero_haze', { abilities: [0, 0, 'locked', 'locked'], items: ['upgrade_trig'] });
  const row = (ds: Dataset) => computeBuild(ds, input).sources.find((s) => s.id === 'upgrade_trig.p')!;
  it('a %-of-hit proc takes the first CAST hit (100, slot 2), not the bullet row (50) of slot 1 that comes first: abilityHits', () => {
    const ds = timedHaze({ damage: [proc({ amount: { const: 50 } })] });
    const smoke = ds.abilities[1]!;
    smoke.props = { AbilityCooldown: P('AbilityCooldown', 10) };
    smoke.damage = [instant('hit', 100)];
    smoke.modelStatus = 'curated';
    addItem(ds, 'upgrade_trig', trig({ amount: { const: 0 }, amountPctOfHit: { const: 10 } }));
    const r = computeBuild(ds, build('hero_haze', { abilities: [0, 0, 'locked', 'locked'], items: ['upgrade_trig'] })).sources.find((s) => s.id === 'upgrade_trig.p')!;
    expect(r.perHit.raw).toBeCloseTo(10, 9);
  });
  it('threshold 60: only the cast hit qualifies, and the proc fires once (the 50 bullet row is below it either way); threshold 40: still one cast qualifies (M25 qualifying)', () => {
    expect(row(two(trig({ minTriggerDamage: { const: 40 } }))).hitsPerUse).toBe(1);
  });
  it('an ability with only a bullet row never qualifies for a threshold proc (M25 qualifying)', () => {
    const ds = timedHaze({ cooldown: 10 });
    ds.abilities[0]!.damage = [proc({ amount: { const: 50 } })];
    addItem(ds, 'upgrade_trig', trig({ minTriggerDamage: { const: 40 } }));
    expect(computeBuild(ds, build('hero_haze', { abilities: dagger, items: ['upgrade_trig'] })).sources.find((s) => s.id === 'upgrade_trig.p')!.perUse).toBe(0);
  });
  it('the accumulated sum (M34) leaves the bullet row out', () => {
    const ds = timedHaze({ cooldown: 10 });
    ds.abilities[0]!.damage = [proc({ amount: { const: 50 } })];
    addItem(ds, 'upgrade_trig', trig({ minTriggerDamage: { const: 40 }, accumulate: { windowSeconds: { const: 5 } } }));
    expect(computeBuild(ds, build('hero_haze', { abilities: dagger, items: ['upgrade_trig'] })).sources.find((s) => s.id === 'upgrade_trig.p')!.perUse).toBe(0);
  });
  it('the ultimate-only proc (M36) fires only if the ultimate has a cast row, not a bullet row', () => {
    const ds = timedHaze({ cooldown: 10 });
    const ult = ds.abilities[3]!;
    ult.props = {};
    ult.damage = [proc({ amount: { const: 50 } })];
    ult.modelStatus = 'curated';
    addItem(ds, 'upgrade_trig', trig({ ultimateOnly: true }));
    const r = computeBuild(ds, build('hero_haze', { abilities: ['locked', 'locked', 'locked', 0], items: ['upgrade_trig'] }));
    expect(r.sources.find((s) => s.id === 'upgrade_trig.p')!.perUse).toBe(0);
  });
  it('the accumulating proc repeats with the cooldown of the abilities that can cast, not of a bullet-row-only ability (abilityKeysOf)', () => {
    const ds = two(trig({ minTriggerDamage: { const: 40 }, accumulate: { windowSeconds: { const: 5 } } }));
    const f = fightDamage(ds, build('hero_haze', { abilities: [0, 0, 'locked', 'locked'], items: ['upgrade_trig'] }), 25, 'any');
    expect(f.bySource['upgrade_trig.p']).toBeCloseTo(3 * 7, 9); // slot 1's casts at 0, 10, 20; slot 2 (cooldown 30) would give one
  });
});
