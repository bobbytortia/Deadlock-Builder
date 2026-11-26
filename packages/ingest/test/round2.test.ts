import { describe, expect, it } from 'vitest';
import { newReportSink } from '../src/errors.ts';
import { normaliseHeroes } from '../src/normalise/heroes.ts';
import { normaliseProps, SENTINELS } from '../src/normalise/props.ts';
import { fixUnits, isLengthKey } from '../src/normalise/unit-fix.ts';
import { inferUnit } from '../src/normalise/units.ts';
import { heroRaw, releases, weaponRaw } from './fixtures.ts';

const prop = (key: string, base: number, unit: string) => ({ key, value: { base, scales: [] }, unit, label: null, cardType: null, conditional: false });
const owner = (key: string, props: Record<string, ReturnType<typeof prop>>) => ({ key, props }) as never;
const api = (entries: Record<string, Record<string, unknown>>) => new Map(Object.entries(entries).map(([k, p]) => [k, { properties: Object.fromEntries(Object.entries(p).map(([pk, v]) => [pk, { value: v }])) }]));

describe('game-unit detection (fixUnits)', () => {
  it('converts when the API bare value equals the wiki value, and lists it', () => {
    const r = newReportSink();
    const o = owner('ability_x', { MaxHeight: prop('MaxHeight', 1700, 'meters'), SlamSpeed: prop('SlamSpeed', 1600, 'meters_per_second') });
    fixUnits([o], api({ ability_x: { MaxHeight: '1700', SlamSpeed: 1600 } }), r);
    expect((o as { props: Record<string, { value: { base: number } }> }).props.MaxHeight!.value.base).toBe(43.18);
    expect((o as { props: Record<string, { value: { base: number } }> }).props.SlamSpeed!.value.base).toBe(40.64);
    expect(r.unitConverted).toEqual([
      { owner: 'ability_x', key: 'MaxHeight', from: 1700, to: 43.18, unit: 'meters' },
      { owner: 'ability_x', key: 'SlamSpeed', from: 1600, to: 40.64, unit: 'meters_per_second' },
    ]);
  });

  it('converts same-key upgrade deltas with the same factor (add only, not multiply)', () => {
    const r = newReportSink();
    const delta = (op: 'add' | 'multiply', value: number) => ({ op, value, scales: [] });
    const o = {
      key: 'ability_z',
      props: { MaxHeight: prop('MaxHeight', 1700, 'meters'), LiftHeight: prop('LiftHeight', 200, 'meters') },
      upgrades: [
        { tier: 1, cost: 1, deltas: { MaxHeight: delta('add', 500), Other: delta('add', 500) }, description: null },
        { tier: 2, cost: 2, deltas: { LiftHeight: delta('multiply', 1.5) }, description: null },
        { tier: 3, cost: 5, deltas: {}, description: null },
      ],
    } as never;
    fixUnits([o], api({ ability_z: { MaxHeight: '1700', LiftHeight: '200' } }), r);
    const u = (o as { upgrades: Array<{ deltas: Record<string, { value: number }> }> }).upgrades;
    expect(u[0]!.deltas.MaxHeight!.value).toBe(12.7);
    expect(u[0]!.deltas.Other!.value).toBe(500); // other keys untouched
    expect(u[1]!.deltas.LiftHeight!.value).toBe(1.5); // multiply is a factor
  });

  it('leaves values alone when the API differs, already has an "m" suffix, or the key is not a length', () => {
    const r = newReportSink();
    const o = owner('i', {
      AbilityCastRange: prop('AbilityCastRange', 28, 'meters'), // API says 1102 (game units) → normal conversion case, wiki is metres
      ChainRadius: prop('ChainRadius', 8, 'meters'), // API "8m": already metres
      LockonConeAngle: prop('LockonConeAngle', 40, 'meters'), // an angle mislabelled as metres
    });
    fixUnits([o], api({ i: { AbilityCastRange: '1102.36', ChainRadius: '8m', LockonConeAngle: '40' } }), r);
    expect(r.unitConverted).toEqual([]);
    expect(isLengthKey('LockonConeAngle')).toBe(false);
    expect(isLengthKey('TechRadiusMultiplier')).toBe(false);
    expect(isLengthKey('CameraDistance')).toBe(true);
  });

  it('never guesses without an API value: lists suspects above 200 m / 100 m/s only', () => {
    const r = newReportSink();
    const o = owner('ability_y', {
      MaxHeight: prop('MaxHeight', 1700, 'meters'), SlamSpeed: prop('SlamSpeed', 150, 'meters_per_second'),
      Range: prop('Range', 25, 'meters'), Speed: prop('Speed', 50, 'meters_per_second'),
    });
    fixUnits([o], null, r);
    expect(r.unitConverted).toEqual([]);
    expect(r.unitSuspect.map((s) => s.key)).toEqual(['MaxHeight', 'SlamSpeed']);
    expect((o as { props: Record<string, { value: { base: number } }> }).props.MaxHeight!.value.base).toBe(1700);
  });
});

describe('angles', () => {
  it('cone-angle keys no longer claim metres', () => {
    expect(inferUnit({ key: 'LockonConeAngle', suffix: null, scaleTypes: [], cardType: 'distance' })).toBe('unknown');
    expect(inferUnit({ key: 'TargetingConeAngle', suffix: null, scaleTypes: [], cardType: 'radius' })).toBe('unknown');
  });
});

describe('sentinels and AbilityCharges', () => {
  it('drops listed sentinels by key and value, counts them, keeps real values', () => {
    expect(SENTINELS).toEqual({ AbilityCooldownBetweenCharge: -1, ChannelMoveSpeed: -1, AbilityChannelTime: 9999 });
    const r = newReportSink();
    const p = normaliseProps('o', { AbilityCooldownBetweenCharge: -1, ChannelMoveSpeed: -1, AbilityChannelTime: 9999, Other: -1 }, new Map(), r);
    expect(Object.keys(p)).toEqual(['Other']); // no global rule: -1 on another key stays
    expect(r.sentinelsDropped.map((s) => s.key)).toEqual(['AbilityCooldownBetweenCharge', 'ChannelMoveSpeed', 'AbilityChannelTime']);
    const real = normaliseProps('o', { AbilityCooldownBetweenCharge: 7, ChannelMoveSpeed: 1.3 }, new Map(), newReportSink());
    expect(Object.keys(real)).toEqual(['AbilityCooldownBetweenCharge', 'ChannelMoveSpeed']);
  });

  it('AbilityCharges is a count even with a max_charges / cooldown scale', () => {
    expect(inferUnit({ key: 'AbilityCharges', suffix: null, scaleTypes: ['charge_cooldown'], cardType: null })).toBe('count');
  });
});

describe('weapon spin', () => {
  const rel = releases({ id: 13, hero: 'Haze', date: '2024-04-24' });
  it('maps spin fields, null when absent; alt fire does not inherit the primary spin', () => {
    const spin = { RoundsPerSecondAtMaxSpin: 11.9, SpinAcceleration: 0.5, SpinDeceleration: 0.25 };
    const a = normaliseHeroes({ hero_haze: heroRaw(13, 'Haze', { Weapon: weaponRaw({ ...spin, AltFire: { BulletDamage: 9 } }) }) }, rel, newReportSink()).heroes[0]!;
    expect(a.weapon.spin).toEqual({ roundsPerSecondAtMaxSpin: 11.9, acceleration: 0.5, deceleration: 0.25 });
    expect(a.altFire!.spin).toBeNull();
    expect(normaliseHeroes({ hero_haze: heroRaw(13, 'Haze') }, rel, newReportSink()).heroes[0]!.weapon.spin).toBeNull();
  });
});
