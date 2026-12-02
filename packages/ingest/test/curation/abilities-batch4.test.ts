/**
 * Ability curation batch 4 (melee scales): Bebop, Drifter, Billy, Viscous, Yamato, Silver.
 * Expected numbers are hand-computed from data/dataset.json props (shown in each comment). The target is the helpers'
 * default: 2500 max health, no resist, so final damage equals the raw amount. Spirit power is set explicitly.
 */
import { describe, expect, it } from 'vitest';
import { computeBuild, fightDamage } from '@dbm/engine';
import type { BuildInputDraft, BuildReport } from '@dbm/schema';
import { ABILITY_BATCH_4 } from '../../src/curation/abilities/batch4.ts';
import { abilityRow, abilityRows, curatedAbility, datasetWith } from './ability-helpers.ts';

const B = ABILITY_BATCH_4;

/** The ability's hero with only `key` unlocked (at `tier`), `boons`, and a what-if weapon % (no items, 0 spirit power extra). */
function draftFor(key: string, tier: 0 | 1 | 2 | 3, boons = 0, weaponDamagePct = 0): BuildInputDraft {
  const a = curatedAbility(B, key);
  const abilities = ['locked', 'locked', 'locked', 'locked'] as BuildInputDraft['abilities'];
  abilities[a.slot - 1] = tier;
  return { heroKey: a.heroKey, boons, abilities, items: [], extra: { spiritPower: 0, weaponDamagePct, fireRatePct: 0 } };
}
const reportFor = (key: string, tier: 0 | 1 | 2 | 3, boons = 0, wd = 0): BuildReport => computeBuild(datasetWith(B), draftFor(key, tier, boons, wd));
const rawOf = (r: BuildReport, id: string): number => {
  const s = r.sources.find((x) => x.id === id);
  if (!s) throw new Error(`no row ${id}`);
  return s.perHit.raw;
};
/** Casts of `key` in a 10 s fight (default build type): the fight's damage from one row ÷ its per-use damage. */
function castsIn10s(key: string, rowId: string, tier: 0 | 1 | 2 | 3): number {
  const draft = draftFor(key, tier);
  const row = computeBuild(datasetWith(B), draft).sources.find((s) => s.id === `${key}.${rowId}`)!;
  return fightDamage(datasetWith(B), draft, 10).bySource[row.id]! / row.perUse!;
}

describe('batch 4: curated abilities', () => {
  it('Hyper Beam: a spirit channel dot of DPS over AbilityChannelTime every Interval', () => {
    const key = 'citadel_ability_bebop_laser_beam';
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage).toHaveLength(1);
    expect(a.damage[0]).toMatchObject({
      id: 'beam', kind: 'dot', damageType: 'spirit', minTier: 0,
      dps: { prop: 'DPS' }, duration: { prop: 'AbilityChannelTime' }, tickInterval: { prop: 'Interval' },
    });
    expect(a.damage[0]).not.toHaveProperty('zone');
    // T0, SP 100: DPS = 160 + 2.511 x 100 = 411.1 per second; each 0.1 s tick 41.11; 11 s channel = 110 ticks -> 4522.1
    const r0 = abilityRow(B, key, 'beam', { tier: 0, spiritPower: 100 });
    expect(r0.perSecond).toBeCloseTo(411.1, 6);
    expect(r0.perHit.final).toBeCloseTo(41.11, 6);
    expect(r0.durationSeconds).toBeCloseTo(11, 6);
    expect(r0.perUse).toBeCloseTo(4522.1, 4);
    // T2 adds 108 DPS: (268 + 251.1) x 11 = 5710.1
    expect(abilityRow(B, key, 'beam', { tier: 2, spiritPower: 100 }).perUse).toBeCloseTo(5710.1, 4);
  });

  it('Rend: the spirit swipe, plus the close-range melee bonus behind a distance condition (light, heavy from T3)', () => {
    const key = 'drifter_blood_blast';
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.minTier, d.condition])).toEqual([
      ['swipe', 'instant', 'spirit', 0, null],
      ['close_melee', 'instant', 'melee', 0, 'ability.drifter_blood_blast.close_range'],
      ['close_heavy_melee', 'instant', 'melee', 3, 'ability.drifter_blood_blast.close_range'],
    ]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'BonusDamage' }, hits: { const: 1 } });
    expect(a.damage[1]).toMatchObject({ amount: { prop: 'Damage' }, hits: { const: 1 }, falloff: false, canCrit: false });
    expect(a.damage[2]).toMatchObject({ amount: { prop: 'DamageHeavyMelee' }, hits: { const: 1 }, falloff: false, canCrit: false });
    expect(a.conditions).toEqual([
      { kind: 'context', id: 'ability.drifter_blood_blast.close_range', label: expect.any(String), source: 'distance', op: 'lte', threshold: { prop: 'RangeForBonusDamage' } },
    ]);
    expect(a.modelNotes).not.toMatch(/AE2|AE6/);
    // T0, SP 100: swipe 40 + 1.4 x 100 = 180; melee 1.2 x light melee 51.5 = 61.8 (distance 0, within 8 m)
    expect(abilityRow(B, key, 'swipe', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(180, 6);
    expect(abilityRow(B, key, 'close_melee', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(61.8, 6);
    // T1 +40: 80 + 140 = 220
    expect(abilityRow(B, key, 'swipe', { tier: 1, spiritPower: 100 }).perUse).toBeCloseTo(220, 6);
    // T3: light part 0 (coefficient x 0), heavy 0.55 x heavy melee 120 = 66
    expect(abilityRow(B, key, 'close_melee', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(0, 9);
    expect(abilityRow(B, key, 'close_heavy_melee', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(66, 6);
    // beyond 8 m only the swipe remains
    const far = abilityRows(B, key, { tier: 3, spiritPower: 100, combat: { distanceMeters: 9, headshotRate: 0, groundStaySeconds: 1.5 } });
    expect(far.filter((r) => (r.perUse ?? 0) > 0).map((r) => r.id)).toEqual([`${key}.swipe`]);
    const at8 = abilityRows(B, key, { tier: 3, spiritPower: 100, combat: { distanceMeters: 8, headshotRate: 0, groundStaySeconds: 1.5 } });
    expect(at8.find((r) => r.id === `${key}.close_heavy_melee`)?.perUse).toBeCloseTo(66, 6);
  });

  it('Rend melee rows read the hero\'s own light and heavy melee rows (5 boons, weapon 40%)', () => {
    const key = 'drifter_blood_blast';
    // T0: L = (51.5 + 1.58 x 5) x (1 + 0.5 x 0.4) = 59.4 x 1.2 = 71.28; Damage = 1.2 x 71.28 = 85.536
    const r0 = reportFor(key, 0, 5, 40);
    expect(rawOf(r0, 'melee.light')).toBeCloseTo(71.28, 9);
    expect(rawOf(r0, `${key}.close_melee`)).toBeCloseTo(0 + 1.2 * rawOf(r0, 'melee.light'), 9);
    expect(rawOf(r0, `${key}.close_melee`)).toBeCloseTo(85.536, 9);
    // T3: H = (120 + 3.6816 x 5) x 1.2 = 138.408 x 1.2 = 166.0896; DamageHeavyMelee = 0.55 x H = 91.34928
    const r3 = reportFor(key, 3, 5, 40);
    expect(rawOf(r3, `${key}.close_heavy_melee`)).toBeCloseTo(0.55 * rawOf(r3, 'melee.heavy'), 9);
    expect(rawOf(r3, `${key}.close_heavy_melee`)).toBeCloseTo(91.34928, 9);
  });

  it('Bashdown: shockwave (spirit, channel lock) and the bat slam (melee; heavy from T3); charges automatic', () => {
    const key = 'ability_punkgoat_ult';
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.minTier])).toEqual([
      ['shockwave', 'instant', 'spirit', 0],
      ['slam', 'instant', 'melee', 0],
      ['heavy_slam', 'instant', 'melee', 3],
    ]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'Damage' }, hits: { const: 1 }, channel: { duration: { prop: 'AbilityChannelTime' } } });
    expect(a.damage[1]).toMatchObject({ amount: { prop: 'MeleeDamage' }, hits: { const: 1 } });
    expect(a.damage[2]).toMatchObject({ amount: { prop: 'HeavyMeleeDamage' }, hits: { const: 1 } });
    expect(a.damage[1]).not.toHaveProperty('channel');
    expect(a.modelNotes).not.toMatch(/AE2|AE6|R8/);
    // SP 100: shockwave 35 + 1.1 x 100 = 145; slam 0.9 x light melee 50 = 45
    expect(abilityRow(B, key, 'shockwave', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(145, 6);
    expect(abilityRow(B, key, 'slam', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(45, 6);
    // T3: slam 0, heavy 0.5 x heavy melee 116 = 58
    expect(abilityRow(B, key, 'slam', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(0, 9);
    expect(abilityRow(B, key, 'heavy_slam', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(58, 6);
    // the slam reads Billy's own light melee row: 3 boons, weapon 20%: L = (50 + 4.74) x 1.1 = 60.214; 0.9 x L = 54.1926
    const r = reportFor(key, 0, 3, 20);
    expect(rawOf(r, `${key}.slam`)).toBeCloseTo(0.9 * rawOf(r, 'melee.light'), 9);
    expect(rawOf(r, `${key}.slam`)).toBeCloseTo(54.1926, 9);
  });

  it('Bashdown casts in a 10 s fight: 1 at T1, 2 at T2 (2 charges 8 s apart), 2 at T3 (5 s apart)', () => {
    const key = 'ability_punkgoat_ult';
    expect(abilityRow(B, key, 'shockwave', { tier: 2 }).charges).toEqual({ count: 2, gapSeconds: 8 });
    expect(castsIn10s(key, 'shockwave', 1)).toBeCloseTo(1, 9);
    // T2: cooldown 25, gap 8: casts at 0 and 8
    expect(castsIn10s(key, 'shockwave', 2)).toBeCloseTo(2, 9);
    expect(castsIn10s(key, 'slam', 2)).toBeCloseTo(2, 9);
    expect(castsIn10s(key, 'heavy_slam', 3)).toBeCloseTo(2, 9);
  });

  it('Power Slash: one full-charge spirit slash', () => {
    const key = 'citadel_ability_power_slash';
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([['slash', 'instant', 'spirit', false]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'FullChargeDamage' }, hits: { const: 1 } });
    // T0, SP 100: 145 + 1.96 x 100 = 341
    expect(abilityRow(B, key, 'slash', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(341, 6);
    // T3: +150 base and +0.53 coefficient: 295 + 2.49 x 100 = 544
    expect(abilityRow(B, key, 'slash', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(544, 6);
  });
});

describe('batch 4: melee abilities curated in Stage 2 (M54)', () => {
  it('Exploding Uppercut: one melee hit of UppercutDamage', () => {
    const key = 'citadel_ability_uppercut';
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([['uppercut', 'instant', 'melee', true]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'UppercutDamage' }, hits: { const: 1 }, falloff: false, canCrit: false });
    expect(a.modelNotes).toMatch(/LandingDamage/);
    expect(a.modelNotes).toMatch(/AE5/);
    // T3, SP 100: 0.01 + 1 x light melee 63 = 63.01
    expect(abilityRow(B, key, 'uppercut', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(63.01, 6);
    // 4 boons, weapon 30%: L = (63 + 6.32) x 1.15 = 79.718; 0.01 + 79.718 = 79.728
    const r = reportFor(key, 0, 4, 30);
    expect(rawOf(r, `${key}.uppercut`)).toBeCloseTo(0.01 + 1 * rawOf(r, 'melee.light'), 9);
    expect(rawOf(r, `${key}.uppercut`)).toBeCloseTo(79.728, 9);
  });

  it('Puddle Punch: melee punch, heavy-melee punch from T3; the light punch is 0 at T3', () => {
    const key = 'viscous_telepunch';
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.minTier, d.approximate])).toEqual([
      ['punch', 'instant', 'melee', 0, false],
      ['heavy_punch', 'instant', 'melee', 3, false],
    ]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'Damage' }, hits: { const: 1 } });
    expect(a.damage[1]).toMatchObject({ amount: { prop: 'DamageHeavyMelee' }, hits: { const: 1 } });
    expect(a.modelNotes).not.toMatch(/AE2|AE6/);
    // T0, SP 100: 20 + 0.6 x 63 = 57.8; T1: 40 + 37.8 = 77.8
    expect(abilityRow(B, key, 'punch', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(57.8, 6);
    expect(abilityRow(B, key, 'punch', { tier: 1, spiritPower: 100 }).perUse).toBeCloseTo(77.8, 6);
    // T3: light 20 + 20 - 40 = 0 with coefficient 0; heavy 40 + 0.6 x 116 = 109.6
    expect(abilityRow(B, key, 'punch', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(0, 9);
    expect(abilityRow(B, key, 'heavy_punch', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(109.6, 6);
    // the heavy punch reads Viscous's heavy melee row: 2 boons, weapon 50%: H = (116 + 5.8184) x 1.25 = 152.273; 40 + 0.6 x H = 131.3638
    const r = reportFor(key, 3, 2, 50);
    expect(rawOf(r, `${key}.heavy_punch`)).toBeCloseTo(40 + 0.6 * rawOf(r, 'melee.heavy'), 9);
    expect(rawOf(r, `${key}.heavy_punch`)).toBeCloseTo(131.3638, 9);
  });

  it('Puddle Punch casts in a 10 s fight: 1 at T0, 2 from T1 (2 charges, 1.7 s apart)', () => {
    const key = 'viscous_telepunch';
    expect(castsIn10s(key, 'punch', 0)).toBeCloseTo(1, 9);
    expect(castsIn10s(key, 'punch', 1)).toBeCloseTo(2, 9);
    // T3: cooldown 10; the recharge started at t = 0 ends at t = 10, outside the window: casts at 0 and 1.7
    expect(castsIn10s(key, 'heavy_punch', 3)).toBeCloseTo(2, 9);
  });

  it('Flying Slash: one melee arrival slash; T3 second charge 5 s later', () => {
    const key = 'citadel_ability_flying_strike';
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([['slash', 'instant', 'melee', true]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'Damage' }, hits: { const: 1 } });
    expect(a.modelNotes).toMatch(/AE5/);
    expect(a.modelNotes).not.toMatch(/AE2|AE6/);
    // SP 100: 1.2 x light melee 55 = 66
    expect(abilityRow(B, key, 'slash', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(66, 6);
    const r = reportFor(key, 0, 6, 10);
    // L = (55 + 9.48) x 1.05 = 67.704; 1.2 x L = 81.2448
    expect(rawOf(r, `${key}.slash`)).toBeCloseTo(1.2 * rawOf(r, 'melee.light'), 9);
    expect(rawOf(r, `${key}.slash`)).toBeCloseTo(81.2448, 9);
    // T2: cooldown 18, 1 cast in 10 s; T3: 2 charges 5 s apart: casts at 0 and 5
    expect(castsIn10s(key, 'slash', 2)).toBeCloseTo(1, 9);
    expect(abilityRow(B, key, 'slash', { tier: 3 }).charges).toEqual({ count: 2, gapSeconds: 5 });
    expect(castsIn10s(key, 'slash', 3)).toBeCloseTo(2, 9);
  });

  it('Boot Kick: the kick as melee damage; BonusDamage stays out (S12)', () => {
    const key = 'ability_werewolf_kickflip';
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([['kick', 'instant', 'melee', true]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'Damage' }, hits: { const: 1 } });
    expect(a.modelNotes).toMatch(/Not counted: BonusDamage.*R5/);
    // SP 100: 0.9 x light melee 50 = 45 (spirit power does not enter)
    expect(abilityRow(B, key, 'kick', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(45, 6);
    const r = reportFor(key, 0, 10, 0);
    // L = 50 + 15.8 = 65.8; 0.9 x L = 59.22
    expect(rawOf(r, `${key}.kick`)).toBeCloseTo(0.9 * rawOf(r, 'melee.light'), 9);
    expect(rawOf(r, `${key}.kick`)).toBeCloseTo(59.22, 9);
  });
});

describe('batch 4: documented exceptions (unmodelled)', () => {
  const cases: Array<[string, RegExp[]]> = [
    ['ability_drifter_hunger', [/Buff only/, /AE5/]],
    ['ability_punkgoat_blasted', [/Buff only/, /AE5/]],
    ['ability_werewolf_unloadgun', [/AE3/, /S12/, /AE5/, /Damage \(40/]],
  ];
  for (const [key, reasons] of cases) {
    it(`${key}: unmodelled, no rows, reason named`, () => {
      const a = curatedAbility(B, key);
      expect(a.modelStatus).toBe('unmodelled');
      expect(a.damage).toEqual([]);
      expect(a.modifiers).toEqual([]);
      for (const r of reasons) expect(a.modelNotes).toMatch(r);
      expect(abilityRows(B, key, { tier: 3, spiritPower: 100 })).toEqual([]);
    });
  }

  it('covers all 11 batch-4 abilities exactly', () => {
    expect(Object.keys(B).sort()).toEqual([
      'ability_drifter_hunger', 'ability_punkgoat_blasted', 'ability_punkgoat_ult', 'ability_werewolf_kickflip',
      'ability_werewolf_unloadgun', 'citadel_ability_bebop_laser_beam', 'citadel_ability_flying_strike',
      'citadel_ability_power_slash', 'citadel_ability_uppercut', 'drifter_blood_blast', 'viscous_telepunch',
    ]);
  });
});
