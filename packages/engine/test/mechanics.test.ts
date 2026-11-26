import { describe, expect, it } from 'vitest';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { computeBuild } from '../src/index.ts';
import { combineMultiplicative, critMultiplier, damageTakenFactor, falloffScale } from '../src/mitigation.ts';
import { resolveValue } from '../src/resolve/index.ts';
import type { Owner } from '../src/types.ts';
import { build } from './helpers.ts';

const ctx = (sp: number) => ({ sp, boons: 0, durationPct: 0, rangePct: 0, cooldownPct: 0, charges: 0 });
const owner = (props: Owner['props'], upgrades: Owner['upgrades'] = [], state = 0): Owner => ({
  kind: 'ability', key: 'x', name: 'x', props, upgrades, state, slot: 1, modelStatus: 'curated', modelNotes: null,
  conditions: [], damage: [], modifiers: [],
});
const prop = (base: number, coef?: number) => ({
  key: 'P', unit: 'flat' as const, label: null, cardType: null, conditional: false,
  value: { base, scales: coef === undefined ? [] : [{ type: 'spirit' as const, coef, multiply: false }] },
});

describe('wiki worked examples', () => {
  it('W1 Flog 65 + 0.8 SP at 20 SP = 81', () => {
    expect(resolveValue(owner({ P: prop(65, 0.8) }), { prop: 'P' }, ctx(20)).value).toBeCloseTo(81, 6);
  });
  it('W2 Tesla 33 + 0.19 SP at 76 SP = 47.44', () => {
    expect(resolveValue(owner({ P: prop(33, 0.19) }), { prop: 'P' }, ctx(76)).value).toBeCloseTo(47.44, 6);
  });
  it('W3 resist 40 and 20 = 52', () => {
    expect(combineMultiplicative([40, 20])).toBeCloseTo(52, 9);
  });
  it('W4 shred 25 and 20 vs 52 = x0.88', () => {
    const shred = combineMultiplicative([25, 20]);
    expect(shred).toBeCloseTo(40, 9);
    expect(damageTakenFactor(52, shred)).toBeCloseTo(0.88, 9);
  });
  it('W5 negative resistance x1.2', () => {
    expect(damageTakenFactor(30, 50)).toBeCloseTo(1.2, 9);
  });
  it('W6 additive pool and parry via the pipeline', () => {
    const ds = makeFixture();
    // Sleep Dagger 65 + 2.2 SP, no SP: raw 65, spirit damage.
    const base = computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] }));
    const dagger = base.sources.find((s) => s.id === 'ability_sleep_dagger.hit')!;
    expect(dagger.perHit.final).toBeCloseTo(65, 6);
    const parried = computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'], conditions: { 'global.target_parried': true } }));
    expect(parried.sources.find((s) => s.id === 'ability_sleep_dagger.hit')!.perHit.final).toBeCloseTo(65 * 1.25, 6);
    // additive pool: add an amp_additive -30 and +20 enemy modifier to a cloned dataset
    const d2 = makeFixture();
    const a = d2.abilities[0]!;
    const mk = (id: string, v: number) => ({
      id, stat: 'amp_additive' as const, target: 'enemy' as const, value: { const: v }, scope: 'all' as const,
      condition: null, minTier: 0, citation: 'damage_amplification' as const, assumptions: [], approximate: false,
    });
    a.modifiers.push(mk('a1', -30));
    const r1 = computeBuild(d2, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] }));
    expect(r1.sources.find((s) => s.id === 'ability_sleep_dagger.hit')!.perHit.final).toBeCloseTo(45.5, 6);
    a.modifiers.push(mk('a2', 20));
    const r2 = computeBuild(d2, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] }));
    expect(r2.sources.find((s) => s.id === 'ability_sleep_dagger.hit')!.perHit.final).toBeCloseTo(58.5, 6);
  });
  it('W7 crit mult with -20 scale = 1.52', () => {
    expect(critMultiplier(-20, 0)).toBeCloseTo(1.52, 9);
  });
  it('W8 falloff', () => {
    const f = { startRange: 19.99, endRange: 46, startScale: 1, endScale: 0.1, bias: 0.5 };
    expect(falloffScale(f, 33)).toBeCloseTo(0.549827, 5);
    expect(falloffScale(f, 10)).toBe(1);
    expect(falloffScale(f, 50)).toBe(0.1);
  });
  it('W9 upgrade deltas', () => {
    const tier = (t: 1 | 2 | 3, d: Record<string, { op: 'add'; value: number; scales: Array<{ type: 'spirit'; coef: number; multiply: boolean }> }>) =>
      ({ tier: t, cost: ({ 1: 1, 2: 2, 3: 5 } as const)[t], deltas: d, description: null });
    const ups = [
      tier(1, { P: { op: 'add', value: 5, scales: [] } }),
      tier(2, { P: { op: 'add', value: 0, scales: [{ type: 'spirit', coef: 0.4, multiply: false }] } }),
      tier(3, {}),
    ] as unknown as Owner['upgrades'];
    expect(resolveValue(owner({ P: prop(10) }, ups, 2), { prop: 'P' }, ctx(10)).value).toBeCloseTo(19, 9);
    expect(resolveValue(owner({ P: prop(10) }, ups, 1), { prop: 'P' }, ctx(10)).value).toBeCloseTo(15, 9);
  });
  it('W10 ability points and unlocks', () => {
    const ds = makeFixture();
    ds.levels = [
      { level: 0, souls: 0, boons: 0, abilityUnlocks: 1, abilityPoints: 0 },
      { level: 1, souls: 1, boons: 1, abilityUnlocks: 1, abilityPoints: 1 },
      { level: 2, souls: 2, boons: 2, abilityUnlocks: 2, abilityPoints: 1 },
      { level: 3, souls: 3, boons: 3, abilityUnlocks: 2, abilityPoints: 2 },
    ];
    const codes = (abilities: any) => computeBuild(ds, build('hero_haze', { boons: 3, abilities })).warnings.map((w) => w.code);
    expect(codes([1, 0, 'locked', 'locked'])).toEqual([]);
    expect(codes([2, 0, 'locked', 'locked'])).toContain('ability_points_exceeded');
    expect(codes([0, 0, 0, 'locked'])).toContain('ability_unlocks_exceeded');
  });
});
