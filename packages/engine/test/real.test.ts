import { describe, expect, it } from 'vitest';
import { computeBuild } from '../src/index.ts';
import { build, hasSnapshot, loadSnapshot, near } from './helpers.ts';

const ds = hasSnapshot ? loadSnapshot() : (undefined as never);
const T = 1e-4;
const eq = (a: number | null | undefined, b: number) => expect(near(a ?? NaN, b, T), `${a} vs ${b}`).toBe(true);
const by = (r: ReturnType<typeof computeBuild>, key: string) => r.sources.filter((s) => s.origin.key === key);
const one = (r: ReturnType<typeof computeBuild>, key: string) => {
  const s = by(r, key);
  expect(s.length, `sources for ${key}: ${r.sources.map((x) => x.id).join(',')}`).toBeGreaterThan(0);
  return s[0]!;
};
const NAPALM = 'ability_incendiary_projectile';
const CC = 'ability_fire_bomb';
const FD = 'ability_flame_dash';
const ABIL = [0, 0, 0, 0] as [0, 0, 0, 0];

describe.skipIf(!hasSnapshot)('real data hand-checked cases', () => {
  it('R1 Haze', () => {
    const r = computeBuild(ds, build('hero_haze'));
    eq(r.summary.weaponDps, 50.095);
    eq(r.summary.weaponSustainedDps, 26.432);
  });

  const inf = () => computeBuild(ds, build('hero_inferno', { boons: 10, abilities: ABIL }));
  it('R2 Infernus 10 boons', () => {
    const r = inf();
    eq(r.stats.bulletDamage.value, 6.38);
    eq(r.summary.weaponDps, 60.7618);
    eq(r.summary.weaponSustainedDps, 33.8761);
    eq(r.stats.spirit_power.value, 11);
    eq(one(r, NAPALM).perHit.final, 46.6);
    eq(one(r, CC).perHit.final, 135.7243);
    const fd = one(r, FD);
    expect(fd.profileKind).toBe('dot');
    eq(fd.perSecond, 37.7);
    expect(fd.hitsPerUse).toBe(6);
    eq(fd.perUse, 113.1);
  });

  const items3 = ['upgrade_clip_size', 'upgrade_improved_spirit'];
  it('R3 Infernus + Extended Magazine + Extra Spirit', () => {
    const r = computeBuild(ds, build('hero_inferno', { boons: 10, abilities: ABIL, items: items3 }));
    eq(r.stats.weapon_damage_pct.value, 17);
    eq(r.stats.bulletDamage.value, 7.4646);
    eq(r.summary.weaponDps, 71.0914);
    expect(r.stats.clipSize.value).toBe(35);
    eq(r.summary.weaponSustainedDps, 44.0947);
    eq(r.stats.spirit_power.value, 28);
    eq(one(r, NAPALM).perHit.final, 56.8);
    eq(one(r, FD).perUse, 148.8);
  });

  it('R4 resists', () => {
    const r = computeBuild(ds, build('hero_inferno', { boons: 10, abilities: ABIL, items: items3, target: { bulletResistPct: 30, spiritResistPct: 20 } }));
    eq(r.sources.find((s) => s.id === 'weapon')!.perHit.final, 5.2252);
    eq(one(r, NAPALM).perHit.final, 45.44);
  });

  it('R5 parry', () => {
    const r = computeBuild(ds, build('hero_inferno', {
      boons: 10, abilities: ABIL, items: items3, target: { bulletResistPct: 30, spiritResistPct: 20 },
      conditions: { 'global.target_parried': true },
    }));
    eq(one(r, NAPALM).perHit.final, 56.8);
  });

  it('R6 Seven headshots', () => {
    const r1 = computeBuild(ds, build('hero_gigawatt', { combat: { distanceMeters: 0, headshotRate: 1 } }));
    eq(r1.sources.find((s) => s.id === 'weapon')!.perHit.final, 17.82);
    eq(r1.summary.weaponDps, 103.9066);
    const r2 = computeBuild(ds, build('hero_gigawatt', { combat: { distanceMeters: 0, headshotRate: 0.5 } }));
    eq(r2.summary.weaponDps, 83.4402);
  });

  it('R7 Violet crit', () => {
    const r = computeBuild(ds, build('hero_artist', { combat: { distanceMeters: 0, headshotRate: 1 } }));
    eq(r.sources.find((s) => s.id === 'weapon')!.perHit.final, 45.6);
  });

  it('R8 Haze falloff', () => {
    const f = (d: number) => computeBuild(ds, build('hero_haze', { combat: { distanceMeters: d, headshotRate: 0 } })).sources.find((s) => s.id === 'weapon')!.perHit.final;
    eq(f(33), 2.8921);
    eq(f(50), 0.526);
  });

  const SC = 'citadel_ability_static_charge';
  it('R9 Seven 20 boons + Boundless Spirit', () => {
    const r = computeBuild(ds, build('hero_gigawatt', { boons: 20, abilities: ABIL, items: ['upgrade_boundless_spirit'] }));
    eq(r.stats.spirit_power.value, 111.55);
    eq(one(r, SC).perHit.final, 123.3629);
  });

  it('R10 Seven full build', () => {
    const items = ['upgrade_boundless_spirit', 'upgrade_clip_size', 'upgrade_rapid_rounds', 'upgrade_improved_spirit'];
    const r = computeBuild(ds, build('hero_gigawatt', { boons: 20, abilities: ABIL, items }));
    eq(r.stats.weapon_damage_pct.value, 20);
    eq(r.stats.bulletDamage.value, 18.72);
    eq(r.stats.roundsPerSecond.value, 6.3557);
    eq(r.summary.weaponDps, 118.9783);
    expect(r.stats.clipSize.value).toBe(37);
    eq(r.summary.weaponSustainedDps, 84.7622);
    eq(r.stats.spirit_power.value, 123.05);
    eq(one(r, SC).perHit.final, 132.4725);
    const ball = r.unmodelled.find((u) => u.origin.key === 'citadel_ability_lightning_ball');
    expect(ball, 'lightning ball in unmodelled').toBeDefined();
    eq(ball!.values.find((v) => v.key === 'DPS')?.value, 136.525);
    expect(by(r, 'citadel_ability_lightning_ball')).toEqual([]);
  });

  it('benchmark: R10 averages < 5 ms', () => {
    const items = ['upgrade_boundless_spirit', 'upgrade_clip_size', 'upgrade_rapid_rounds', 'upgrade_improved_spirit'];
    const input = build('hero_gigawatt', { boons: 20, abilities: ABIL, items });
    computeBuild(ds, input);
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) computeBuild(ds, input);
    const avg = (performance.now() - t0) / 200;
    console.log(`avg ms per computeBuild: ${avg.toFixed(3)}`);
    expect(avg).toBeLessThan(5);
  });
});

describe('live dataset globals (item-effects Task 3)', () => {
  it('has the self-health toggle, default on', async () => {
    const { hasDataset, loadDataset } = await import('./helpers.ts');
    if (!hasDataset) return;
    const c = loadDataset().globalConditions.find((g) => g.id === 'global.self_health_high');
    expect(c).toEqual({ kind: 'toggle', id: 'global.self_health_high', label: 'Your health is above the item thresholds', default: true });
  });
});
