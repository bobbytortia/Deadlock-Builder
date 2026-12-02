/**
 * Ability curation batch 4 (melee scales): Bebop, Drifter, Billy, Viscous, Yamato, Silver.
 * Expected numbers are hand-computed from data/dataset.json props (shown in each comment). The target is the helpers'
 * default: 2500 max health, no resist, so final damage equals the raw amount. Spirit power is set explicitly.
 */
import { describe, expect, it } from 'vitest';
import { ABILITY_BATCH_4 } from '../../src/curation/abilities/batch4.ts';
import { abilityRow, abilityRows, curatedAbility } from './ability-helpers.ts';

const B = ABILITY_BATCH_4;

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

  it('Rend: the spirit swipe (BonusDamage) only; the melee part is left out', () => {
    const key = 'drifter_blood_blast';
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([['swipe', 'instant', 'spirit', true]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'BonusDamage' }, hits: { const: 1 } });
    expect(a.modelNotes).toMatch(/Not counted: .*melee.*\(AE2/);
    // T0, SP 100: 40 + 1.4 x 100 = 180
    expect(abilityRow(B, key, 'swipe', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(180, 6);
    // T1 +40: 80 + 140 = 220
    expect(abilityRow(B, key, 'swipe', { tier: 1, spiritPower: 100 }).perUse).toBeCloseTo(220, 6);
    // no melee row (the auto row on Damage is replaced)
    expect(abilityRows(B, key, { tier: 3, spiritPower: 100 }).map((s) => s.id)).toEqual([`${key}.swipe`]);
  });

  it('Bashdown: the spirit shockwave (Damage) only; melee and charges are left out', () => {
    const key = 'ability_punkgoat_ult';
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([['shockwave', 'instant', 'spirit', true]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'Damage' }, hits: { const: 1 } });
    expect(a.modelNotes).toMatch(/Not counted: .*melee.*\(AE2/);
    expect(a.modelNotes).toMatch(/\(AE6\)/);
    // SP 100: 35 + 1.1 x 100 = 145
    expect(abilityRow(B, key, 'shockwave', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(145, 6);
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

describe('batch 4: documented exceptions (unmodelled)', () => {
  const cases: Array<[string, RegExp[]]> = [
    ['citadel_ability_uppercut', [/AE2/, /LandingDamage/, /AE5/]],
    ['ability_drifter_hunger', [/Buff only/, /AE5/]],
    ['ability_punkgoat_blasted', [/Buff only/, /AE5/]],
    ['viscous_telepunch', [/AE2/, /AE6/, /-40/]],
    ['citadel_ability_flying_strike', [/AE2/, /AE5/, /AE6/]],
    ['ability_werewolf_unloadgun', [/AE3/, /AE10/, /AE5/, /Damage \(40/]],
    ['ability_werewolf_kickflip', [/AE2/, /BonusDamage/, /R5/]],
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
