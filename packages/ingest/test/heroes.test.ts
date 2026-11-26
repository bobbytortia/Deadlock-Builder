import { describe, expect, it } from 'vitest';
import { newReportSink } from '../src/errors.ts';
import { normaliseHeroes } from '../src/normalise/heroes.ts';
import { heroRaw, releases, weaponRaw } from './fixtures.ts';

const run = (data: Record<string, unknown>, rel: unknown) => normaliseHeroes(data, rel, newReportSink());

describe('heroes', () => {
  it('joins the roster by id and maps base, perBoon, spiritScaling, weapon', () => {
    const { heroes } = run({ hero_haze: heroRaw(13, 'Haze') }, releases({ id: 13, hero: 'Haze', date: '2024-04-24' }));
    expect(heroes).toHaveLength(1);
    const h = heroes[0]!;
    expect(h).toMatchObject({ id: 13, key: 'hero_haze', name: 'Haze', releaseDate: '2024-04-24', altFire: null, forms: [] });
    expect(h.perBoon).toMatchObject({ bulletDamage: 0.143, spiritPower: 0.5, maxHealth: 33, bulletResist: 0, oracleDps: 1.3619 });
    expect(h.spiritScaling).toMatchObject({ clipSize: 0.5, oracleSustainedDps: 0.2471, bulletDamage: 0 });
    expect(h.weapon).toMatchObject({ bulletDamage: 5.26, ammoPerShot: 1, bulletsPerShot: 1, oracle: { dps: 50.095, sustainedDps: 26.432 } });
    expect(h.weapon.falloff).toEqual({ startRange: 19.99, endRange: 46, startScale: 1, endScale: 0.1, bias: 0.5 });
    expect(h.abilityKeys).toEqual(['ability_haze_1', 'ability_haze_2', 'ability_haze_3', 'ability_haze_4']);
  });

  it('a dated hero missing from HeroData throws', () => {
    expect(() => run({}, releases({ id: 99, hero: 'Ghost', date: '2024-01-01' }))).toThrow(/missing from HeroData/);
  });

  it('undated heroes are not in the roster; InDevelopment is ignored for dated ones', () => {
    const { heroes } = run(
      { hero_baba: heroRaw(80, 'Baba', { InDevelopment: true }), hero_x: heroRaw(81, 'X') },
      releases({ id: 80, hero: 'Baba', date: '2026-10-06' }, { id: 81, hero: 'X' }),
    );
    expect(heroes.map((h) => h.key)).toEqual(['hero_baba']);
  });

  it('an unknown LevelScaling key throws; PowerIncreases is ignored', () => {
    const bad = heroRaw(13, 'Haze');
    bad.LevelScaling = { ...bad.LevelScaling, BrandNew: 1 } as typeof bad.LevelScaling;
    expect(() => run({ hero_haze: bad }, releases({ id: 13, hero: 'Haze', date: '2024-04-24' }))).toThrow(/unknown LevelScaling key "BrandNew"/);
  });

  it('an unknown SpiritScaling key throws', () => {
    const bad = heroRaw(13, 'Haze', { SpiritScaling: { Nonsense: 1 } });
    expect(() => run({ hero_haze: bad }, releases({ id: 13, hero: 'Haze', date: '2024-04-24' }))).toThrow(/unknown SpiritScaling key/);
  });

  it('starting resists are read and reported', () => {
    const r = newReportSink();
    const { heroes } = normaliseHeroes({ hero_baba: heroRaw(80, 'Baba', { BulletResist: -7, TechResist: 8 }) }, releases({ id: 80, hero: 'Baba', date: '2026-10-06' }), r);
    expect(heroes[0]!.base).toMatchObject({ bulletResist: -7, spiritResist: 8 });
    expect(r.heroStartingResists).toEqual([{ hero: 'hero_baba', bulletResist: -7, spiritResist: 8 }]);
  });

  it('a missing ability slot throws', () => {
    const bad = heroRaw(13, 'Haze');
    delete (bad.BoundAbilities as Record<string, unknown>)['3'];
    expect(() => run({ hero_haze: bad }, releases({ id: 13, hero: 'Haze', date: '2024-04-24' }))).toThrow(/slot 3/);
  });

  it('BulletsPerShot 0 or missing becomes 1', () => {
    const a = heroRaw(13, 'Haze', { Weapon: weaponRaw({ BulletsPerShot: 0, BulletsPerBurst: undefined }) });
    const { heroes } = run({ hero_haze: a }, releases({ id: 13, hero: 'Haze', date: '2024-04-24' }));
    expect(heroes[0]!.weapon).toMatchObject({ bulletsPerShot: 1, bulletsPerBurst: 1 });
  });

  it('alt fire falls back to primary values and reports each fallback', () => {
    const r = newReportSink();
    const alt = { BulletDamage: 50, RoundsPerSecond: 0.95, ClipSize: 9, AmmoConsumedPerShot: 3, CanCrit: false, NameKey: 'citadel_weapon_alt' };
    const { heroes } = normaliseHeroes({ hero_haze: heroRaw(13, 'Haze', { Weapon: weaponRaw({ AltFire: alt }) }) }, releases({ id: 13, hero: 'Haze', date: '2024-04-24' }), r);
    expect(heroes[0]!.altFire).toMatchObject({ bulletDamage: 50, ammoPerShot: 3, canCrit: false, reloadTime: 2.35, nameKey: 'citadel_weapon_alt' });
    expect(r.altFireFallbacks.some((f) => f.hero === 'hero_haze' && f.field === 'ReloadTime')).toBe(true);
  });

  it('Silver gets a transformed form activated by her slot-4 ability; other *_transformed keys fail', () => {
    const silver = heroRaw(55, 'Silver');
    const form = heroRaw(0, 'Silver (Transformed)', { Id: null, Weapon: weaponRaw({ NameKey: undefined }) });
    const r = newReportSink();
    const { heroes } = normaliseHeroes({ hero_werewolf: silver, hero_werewolf_transformed: form }, releases({ id: 55, hero: 'Silver', date: '2025-01-01' }), r);
    expect(heroes[0]!.forms).toHaveLength(1);
    expect(heroes[0]!.forms[0]).toMatchObject({ key: 'hero_werewolf_transformed', activatedByAbility: 'ability_silver_4' });
    expect(r.formDifferences.length).toBeGreaterThan(0);
    expect(() => run({ hero_haze: heroRaw(13, 'Haze'), hero_x_transformed: heroRaw(9, 'Xt') }, releases({ id: 13, hero: 'Haze', date: '2024-04-24' }))).toThrow(/unexpected form/);
  });

  it('sorts by name', () => {
    const { heroes } = run(
      { hero_b: heroRaw(2, 'Bravo'), hero_a: heroRaw(1, 'Alpha') },
      releases({ id: 2, hero: 'Bravo', date: '2024-01-01' }, { id: 1, hero: 'Alpha', date: '2024-01-01' }),
    );
    expect(heroes.map((h) => h.name)).toEqual(['Alpha', 'Bravo']);
  });
});
