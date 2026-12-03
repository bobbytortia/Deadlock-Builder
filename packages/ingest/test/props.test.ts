import { describe, expect, it } from 'vitest';
import { IngestError, newReportSink } from '../src/errors.ts';
import { normaliseProps, parseDelta, parseNumericString, type CardMetaMap } from '../src/normalise/props.ts';

const cards: CardMetaMap = new Map([
  ['Damage', { label: 'Damage', cardType: 'tech_damage', conditional: false }],
  ['Proc', { label: null, cardType: null, conditional: true }],
]);
const run = (raw: Record<string, unknown>) => normaliseProps('owner', raw, cards, newReportSink());

describe('normaliseProps', () => {
  it('plain numbers', () => {
    const p = run({ ChainCount: 4 });
    expect(p.ChainCount).toMatchObject({ key: 'ChainCount', value: { base: 4, scales: [] }, unit: 'count', label: null, cardType: null, conditional: false });
  });
  it('{Value, Scale} with card metadata', () => {
    const p = run({ Damage: { Value: 65, Scale: { Value: 2.2, Type: 'spirit' } } });
    expect(p.Damage).toMatchObject({ value: { base: 65, scales: [{ type: 'spirit', coef: 2.2, multiply: false }] }, unit: 'flat', label: 'Damage', cardType: 'tech_damage' });
  });
  it('Scale arrays', () => {
    const p = run({ SleepWakeUpDelay: { Value: 0.1, Scale: [{ Value: 0.002, Type: 'spirit' }, { Value: 1, Type: 'duration' }] } });
    expect(p.SleepWakeUpDelay?.value.scales.map((s) => s.type)).toEqual(['spirit', 'duration']);
    expect(p.SleepWakeUpDelay?.unit).toBe('seconds');
  });
  it('Multiply flags on scales', () => {
    const p = run({ X: { Value: 2, Scale: { Value: 0.04, Type: 'spirit', Multiply: true } } });
    expect(p.X?.value.scales[0]?.multiply).toBe(true);
  });
  it('numeric strings with a unit suffix', () => {
    const p = run({ ChainRadius: '8m', SlowDuration: '0.5s', Pct: '25%' });
    expect(p.ChainRadius).toMatchObject({ value: { base: 8 }, unit: 'meters' });
    expect(p.SlowDuration).toMatchObject({ value: { base: 0.5 }, unit: 'seconds' });
    expect(p.Pct).toMatchObject({ value: { base: 25 }, unit: 'percent' });
  });
  it('a bad string fails, naming owner and key', () => {
    expect(() => run({ Weird: 'asdasd' })).toThrow(/owner\.Weird/);
    expect(() => run({ Weird: 'asdasd' })).toThrow(IngestError);
  });
  it('an unknown Scale.Type fails', () => {
    expect(() => run({ X: { Value: 1, Scale: { Value: 1, Type: 'brand_new' } } })).toThrow(/unknown Scale\.Type/);
  });
  it('skips booleans, arrays, modifier objects, null and listed keys', () => {
    const p = run({
      IsDisabled: false, BehaviourBits: ['a'], Mod: { Class: 'X', Subclass: 'Y' }, Nothing: null, Key: 'abc',
      Name: 'N', Cost: 800, Tier: 2, Components: ['a'], PropertyUpgrades: { A: 1 }, CorruptedUpgrades: { A: 1 }, Real: 1,
    });
    expect(Object.keys(p)).toEqual(['Real']);
  });
  it('skips empty strings and null Values (and reports them)', () => {
    const r = newReportSink();
    const p = normaliseProps('o', { E: '', N: { Value: null, Scale: { Value: 1, Type: 'power_increase' } } }, cards, r);
    expect(p).toEqual({});
    expect(r.skippedEmptyStrings).toHaveLength(1);
    expect(r.nullValueProps).toHaveLength(1);
  });
  it('flags conditional props from the card', () => {
    expect(run({ Proc: 5 }).Proc?.conditional).toBe(true);
  });
  it('records unknown units', () => {
    const r = newReportSink();
    normaliseProps('o', { Spread: 3 }, new Map(), r);
    expect(r.unknownUnits).toEqual([{ owner: 'o', key: 'Spread' }]);
  });
});

describe('parseNumericString', () => {
  it('parses suffixes and rejects text', () => {
    expect(parseNumericString('-1.5m')).toEqual({ value: -1.5, suffix: 'm' });
    expect(parseNumericString('2s')).toEqual({ value: 2, suffix: 's' });
    expect(parseNumericString('abc')).toBeNull();
  });
});

describe('parseDelta (upgrades, A6)', () => {
  it('number → add', () => expect(parseDelta('a', 'AbilityCooldown', -17)).toEqual({ op: 'add', value: -17, scales: [] }));
  it('{Value, Scale} → add with scales', () =>
    expect(parseDelta('a', 'ProcDamage', { Value: 40, Scale: { Value: 0.8, Type: 'spirit' } })).toEqual({
      op: 'add', value: 40, scales: [{ type: 'spirit', coef: 0.8, multiply: false }],
    }));
  it('Multiply: true → multiply', () => {
    expect(parseDelta('a', 'SilenceDuration', { Value: 1.3333, Multiply: true })).toEqual({ op: 'multiply', value: 1.3333, scales: [] });
    expect(parseDelta('a', 'StompDamagePerMeterPrimary', { Value: 2.2, Scale: { Value: 0.04, Type: 'spirit' }, Multiply: true })?.op).toBe('multiply');
  });
  it('Multiply only on the Scale → add, the scale keeps multiply (A6, ruling S8: Puddle Punch, Flawless Advance T3)', () => {
    expect(parseDelta('a', 'Damage', { Value: -40, Scale: { Value: 0, Type: 'melee', Multiply: true } })).toEqual({
      op: 'add', value: -40, scales: [{ type: 'melee', coef: 0, multiply: true }],
    });
    expect(parseDelta('a', 'PerfectDamage', { Value: 65, Scale: { Value: 1.15, Type: 'spirit', Multiply: true } })).toEqual({
      op: 'add', value: 65, scales: [{ type: 'spirit', coef: 1.15, multiply: true }],
    });
  });
  it('Multiply on both the entry and its Scale → multiply, as before (Baba Hexing Brew T3)', () => {
    expect(parseDelta('a', 'DamagePerSecond', { Value: 1.3333, Scale: { Value: 1.3333, Type: 'spirit', Multiply: true }, Multiply: true })).toEqual({
      op: 'multiply', value: 1.3333, scales: [{ type: 'spirit', coef: 1.3333, multiply: true }],
    });
  });
  it('numeric string → number', () => expect(parseDelta('a', 'SlowDuration', '2s')).toEqual({ op: 'add', value: 2, scales: [] }));
  it('DescKey is not a delta', () => expect(parseDelta('a', 'DescKey', 'x_t1_desc')).toBeNull());
});
