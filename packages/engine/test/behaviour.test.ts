import { describe, expect, it } from 'vitest';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { computeBuild, sweep } from '../src/index.ts';
import { build } from './helpers.ts';

const ds = makeFixture();
const locked = ['locked', 'locked', 'locked', 'locked'] as const;

describe('behaviour', () => {
  it('locked ability produces no sources', () => {
    const r = computeBuild(ds, build('hero_haze', { abilities: [...locked] }));
    expect(r.sources.some((s) => s.origin.kind === 'ability')).toBe(false);
    const r2 = computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] }));
    expect(r2.sources.some((s) => s.origin.kind === 'ability')).toBe(true);
  });
  it('minTier gating', () => {
    const shred = (tier: 0 | 1 | 2) =>
      computeBuild(ds, build('hero_haze', { abilities: [tier, 'locked', 'locked', 'locked'], conditions: { 'ability.ability_sleep_dagger.target_hit': true } })).stats.bullet_resist_shred.value;
    expect(shred(0)).toBe(0);
    expect(shred(1)).not.toBe(0);
    expect(shred(2)).not.toBe(0);
  });
  it('unknown item warns and the rest computes', () => {
    const r = computeBuild(ds, build('hero_haze', { items: ['nope', 'upgrade_pristine_emblem'] }));
    expect(r.warnings.map((w) => w.code)).toContain('unknown_item');
    expect(r.stats.weapon_damage_pct.value).toBeGreaterThan(0);
  });
  it('duplicates, too many items, unknown hero, unknown condition never throw', () => {
    const items = Array.from({ length: 13 }, () => 'upgrade_pristine_emblem');
    const r = computeBuild(ds, build('hero_haze', { items, conditions: { 'global.nothing': true } }));
    const codes = r.warnings.map((w) => w.code);
    expect(codes).toContain('too_many_items');
    expect(codes).toContain('duplicate_item');
    expect(codes).toContain('unknown_condition');
    const u = computeBuild(ds, build('hero_nobody'));
    expect(u.warnings[0]?.code).toBe('unknown_hero');
    expect(u.sources).toEqual([]);
  });
  it('sweep over boons is monotone', () => {
    const pts = sweep(ds, build('hero_haze'), { kind: 'boons' }, Array.from({ length: 36 }, (_, i) => i));
    expect(pts).toHaveLength(36);
    for (let i = 1; i < pts.length; i++) expect(pts[i]!.summary.weaponDps).toBeGreaterThanOrEqual(pts[i - 1]!.summary.weaponDps);
    expect(pts[0]!.bySource.weapon).toBeGreaterThan(0);
  });
  it('is pure', () => {
    const input = Object.freeze(build('hero_haze', { items: Object.freeze(['upgrade_pristine_emblem']) as any, conditions: Object.freeze({}) as any, boons: 5 }));
    const a = computeBuild(ds, input);
    const b = computeBuild(ds, input);
    expect(b).toEqual(a);
  });
  it('every formula trace step cites something', () => {
    const r = computeBuild(ds, build('hero_haze', { boons: 5, items: ['upgrade_pristine_emblem', 'upgrade_chain_lightning'], combat: { distanceMeters: 30, headshotRate: 0.5 } }));
    const steps = [...r.sources.flatMap((s) => s.trace), ...Object.values(r.stats).flatMap((s) => s.trace)];
    const bad = steps.filter((s) => s.op !== 'base' && s.citation === null && s.assumption === null);
    expect(bad).toEqual([]);
  });
});

describe('M8 shred sign, M6 exceptions, approximate flag', () => {
  const withShred = (value: number) => {
    const d = makeFixture();
    d.abilities[0]!.modifiers.push({
      id: 'raw_shred', stat: 'bullet_resist_shred', target: 'enemy', value: { const: value }, scope: 'weapon',
      condition: null, minTier: 0, citation: 'damage_resistance', assumptions: [], approximate: false,
    });
    return computeBuild(d, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'], target: { bulletResistPct: 30 } }));
  };
  it('negative raw shred -10 is 10% shred', () => {
    const w = withShred(-10).sources.find((s) => s.id === 'weapon')!;
    expect(w.perHit.final).toBeCloseTo(5.26 * 0.8, 9); // 30% resist - 10% shred
    expect(withShred(10).sources.find((s) => s.id === 'weapon')!.perHit.final).toBeCloseTo(5.26 * 0.8, 9);
  });

  const range = (key: string, d: number) => {
    const ds2 = makeFixture();
    const h = ds2.heroes[0]!;
    h.key = key;
    ds2.abilities.forEach((a) => (a.heroKey = key));
    return computeBuild(ds2, build(key, { abilities: [...locked], combat: { distanceMeters: d, headshotRate: 0 } }));
  };
  it('range-limited heroes are approximate beyond endRange (endRange 46)', () => {
    for (const k of ['hero_fencer', 'hero_necro', 'hero_bebop', 'hero_drifter']) {
      const far = range(k, 50).sources.find((s) => s.id === 'weapon')!;
      expect(far.approximate, k).toBe(true);
      expect(far.trace.some((t) => t.label === 'may deal no damage at this range')).toBe(true);
      const near = range(k, 40).sources.find((s) => s.id === 'weapon')!;
      expect(near.approximate, k).toBe(false);
    }
    expect(range('hero_haze', 50).sources.find((s) => s.id === 'weapon')!.approximate).toBe(false);
  });
  it('Apollo and Graves have no falloff', () => {
    expect(range('hero_fencer', 40).sources.find((s) => s.id === 'weapon')!.perHit.final).toBeCloseTo(5.26, 9);
    expect(range('hero_haze', 40).sources.find((s) => s.id === 'weapon')!.perHit.final).toBeLessThan(5.26);
  });
  it('A3 and A13 are listed but do not set approximate', () => {
    const r = computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'], combat: { distanceMeters: 30, headshotRate: 0 } }));
    const w = r.sources.find((s) => s.id === 'weapon')!;
    expect(w.assumptions).toContain('A3');
    expect(w.approximate).toBe(false);
    const dagger = r.sources.find((s) => s.id === 'ability_sleep_dagger.hit')!;
    expect(dagger.assumptions).toContain('A13');
    expect(dagger.approximate).toBe(false);
  });
});

describe('labels', () => {
  it('"Damage" profiles take the owner name; others are prefixed', () => {
    const d = makeFixture();
    d.abilities[0]!.damage[0]!.label = 'Damage';
    expect(computeBuild(d, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] })).sources.find((s) => s.id === 'ability_sleep_dagger.hit')!.label).toBe('Sleep Dagger');
    d.abilities[0]!.damage[0]!.label = 'Damage Per Second';
    expect(computeBuild(d, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] })).sources.find((s) => s.id === 'ability_sleep_dagger.hit')!.label).toBe('Sleep Dagger — Damage Per Second');
  });
});
