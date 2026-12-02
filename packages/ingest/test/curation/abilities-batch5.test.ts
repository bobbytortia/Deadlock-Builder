/**
 * Ability batch 5 (Venator, Rat King, Deadman Danny, Paradox, Wraith). Values from data/dataset.json (Data:AbilityData);
 * target 2500 max health, 0 resists (the helper default), so a spirit hit's final damage is its resolved amount.
 */
import { describe, expect, it } from 'vitest';
import { ABILITY_BATCH_5 } from '../../src/curation/abilities/batch5.ts';
import { abilityRow, abilityRows, curatedAbility } from './ability-helpers.ts';

const B = ABILITY_BATCH_5;

describe('batch 5 covers its 13 abilities', () => {
  it('has exactly the batch-5 keys', () => {
    expect(Object.keys(B).sort()).toEqual(
      [
        'ability_priest_knockback',
        'ability_priest_weaponswap',
        'ability_ratking_scrap_grenade',
        'ability_ratking_ratnibble',
        'ability_deadpack_chargeblast',
        'ability_deadpack_rocketeer',
        'ability_deadpack_flamethrower',
        'ability_deadpack_ultimate',
        'citadel_ability_chrono_time_wall',
        'citadel_ability_chrono_kinetic_carbine',
        'citadel_ability_chrono_swap',
        'citadel_ability_card_toss',
        'citadel_ability_wraith_rapidfire',
      ].sort(),
    );
  });
});

describe('unmodelled (R3/R4): no rows, modelNotes name the reason', () => {
  const cases: Array<[string, RegExp[]]> = [
    ['ability_priest_knockback', [/AE2/, /weapon damage/]],
    ['ability_priest_weaponswap', [/AE2/, /AE10/]],
    ['ability_ratking_scrap_grenade', [/AE2/]],
    ['ability_ratking_ratnibble', [/R5/, /AE7/, /AE6/]],
    ['citadel_ability_chrono_time_wall', [/AE5/, /FriendlyBulletDamageBonus/]],
    ['citadel_ability_chrono_kinetic_carbine', [/AE2/, /weapon_power/]],
    ['citadel_ability_card_toss', [/AE6/, /card generation rate/, /over-counts/]],
    ['citadel_ability_wraith_rapidfire', [/AE4/, /AE5/]],
  ];
  for (const [key, reasons] of cases) {
    it(key, () => {
      const a = curatedAbility(B, key);
      expect(a.modelStatus).toBe('unmodelled');
      expect(a.damage).toEqual([]);
      expect(a.modifiers).toEqual([]);
      for (const r of reasons) expect(a.modelNotes).toMatch(r);
      expect(abilityRows(B, key, { tier: 3, spiritPower: 100 })).toEqual([]);
    });
  }
});

describe('Strix Salvo (Deadman Danny, rev 246578)', () => {
  const key = 'ability_deadpack_chargeblast';
  it('profiles: missile and marked hits, the mark behind a default-on toggle', () => {
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType])).toEqual([
      ['missile', 'instant', 'spirit'],
      ['marked', 'instant', 'spirit'],
    ]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'Damage' }, hits: { const: 1 }, condition: null });
    expect(a.damage[1]).toMatchObject({ amount: { prop: 'CoatedDamage' }, hits: { const: 1 }, condition: 'ability.ability_deadpack_chargeblast.spend_mark' });
    expect(a.conditions).toEqual([
      { kind: 'toggle', id: 'ability.ability_deadpack_chargeblast.spend_mark', label: expect.any(String), default: true },
    ]);
  });
  it('T0 at 100 SP: missile 27 + 0.62 x 100 = 89; marked 45 + 1.012 x 100 = 146.2', () => {
    expect(abilityRow(B, key, 'missile', { tier: 0, spiritPower: 100 }).perHit.final).toBeCloseTo(89, 6);
    expect(abilityRow(B, key, 'marked', { tier: 0, spiritPower: 100 }).perHit.final).toBeCloseTo(146.2, 6);
  });
  it('T3 at 100 SP: missile (27 + 30) + (0.62 + 0.322) x 100 = 151.2; marked (45 + 45) + (1.012 + 0.322) x 100 = 223.4', () => {
    expect(abilityRow(B, key, 'missile', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(151.2, 6);
    expect(abilityRow(B, key, 'marked', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(223.4, 6);
  });
  it('the marked hit is gone with the toggle off', () => {
    const rows = abilityRows(B, key, { spiritPower: 100, conditions: { 'ability.ability_deadpack_chargeblast.spend_mark': false } });
    const marked = rows.find((r) => r.id === `${key}.marked`);
    expect(marked === undefined || marked.perUse === 0).toBe(true);
    expect(rows.find((r) => r.id === `${key}.missile`)?.perUse).toBeCloseTo(89, 6);
  });
});

describe('Chimera Mk1 (Deadman Danny, rev 246578)', () => {
  const key = 'ability_deadpack_rocketeer';
  it('one approximate spirit explosion; the weapon-scaled part is named as not counted', () => {
    const a = curatedAbility(B, key);
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([['explosion', 'instant', 'spirit', true]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'ExplosionDamage' }, hits: { const: 1 } });
    expect(a.modelNotes).toMatch(/Not counted: weapon-scaled part ExplosionBulletDamage \(AE2\)/);
  });
  it('T0 at 100 SP: 70 + 1.5 x 100 = 220; T3: (70 + 120) + 150 = 340', () => {
    expect(abilityRow(B, key, 'explosion', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(220, 6);
    expect(abilityRow(B, key, 'explosion', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(340, 6);
  });
});

describe('Jettison Fuel (Deadman Danny, rev 246578)', () => {
  const key = 'ability_deadpack_flamethrower';
  it('only the spirit backblast; the weapon DPS spray is not curated', () => {
    const a = curatedAbility(B, key);
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([['backblast', 'instant', 'spirit', true]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'ScorchDamage' }, hits: { const: 1 } });
    expect(a.modelNotes).toMatch(/Not counted: weapon-scaled part.*AE2/);
    expect(a.modelNotes).toMatch(/AE5/);
  });
  it('T0 at 100 SP: 35 + 0.95 x 100 = 130; T2: (35 + 60) + 95 = 190', () => {
    expect(abilityRow(B, key, 'backblast', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(130, 6);
    expect(abilityRow(B, key, 'backblast', { tier: 2, spiritPower: 100 }).perUse).toBeCloseTo(190, 6);
  });
});

describe('Close The Deal (Deadman Danny, rev 246578)', () => {
  const key = 'ability_deadpack_ultimate';
  it('impact only; the fall and the low-health bonus are named as not counted', () => {
    const a = curatedAbility(B, key);
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([['impact', 'instant', 'spirit', true]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'Damage' }, hits: { const: 1 } });
    expect(a.modelNotes).toMatch(/falling damage.*AE7/);
    expect(a.modelNotes).toMatch(/BonusDamagePercent.*AE7/);
  });
  it('T0 at 100 SP: 70 + 1 x 100 = 170; T1: (70 + 90) + 100 = 260', () => {
    expect(abilityRow(B, key, 'impact', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(170, 6);
    expect(abilityRow(B, key, 'impact', { tier: 1, spiritPower: 100 }).perUse).toBeCloseTo(260, 6);
  });
});

describe('Paradoxical Swap (Paradox, rev 244420)', () => {
  const key = 'citadel_ability_chrono_swap';
  it('one spirit hit of SwapDamage; T3 max-health damage named as not counted', () => {
    const a = curatedAbility(B, key);
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([['swap', 'instant', 'spirit', true]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'SwapDamage' }, hits: { const: 1 } });
    expect(a.modelNotes).toMatch(/MaxHealthDamage.*AE10/);
  });
  it('T0 at 100 SP: 150 + 1.1 x 100 = 260 (unchanged at T3: the T3 delta is MaxHealthDamage)', () => {
    expect(abilityRow(B, key, 'swap', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(260, 6);
    expect(abilityRow(B, key, 'swap', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(260, 6);
  });
});
