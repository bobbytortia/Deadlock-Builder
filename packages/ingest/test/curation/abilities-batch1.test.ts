/**
 * Ability batch 1 (The Doorman, Dynamo, Mo & Krill): profile shapes and hand-computed totals.
 * Spirit scaling is value + coef × spirit power. Target: 2500 max health, 0 resists (helper defaults).
 */
import { describe, expect, it } from 'vitest';
import { ABILITY_BATCH_1 } from '../../src/curation/abilities/batch1.ts';
import { abilityRow, abilityRows, curatedAbility } from './ability-helpers.ts';

const B = ABILITY_BATCH_1;

function shapes(key: string) {
  return curatedAbility(B, key).damage.map((d) => ({ id: d.id, kind: d.kind, minTier: d.minTier, condition: d.condition }));
}

describe('ability batch 1', () => {
  it('has exactly the five batch-1 abilities, all curated', () => {
    expect(Object.keys(B).sort()).toEqual(
      ['ability_burrow', 'ability_doorman_hotel', 'ability_doorman_luggage_cart', 'ability_ult_combo', 'citadel_ability_self_vacuum'].sort(),
    );
    for (const key of Object.keys(B)) expect(curatedAbility(B, key).modelStatus).toBe('curated');
  });

  describe('Luggage Cart', () => {
    const key = 'ability_doorman_luggage_cart';
    const wall = 'ability.ability_doorman_luggage_cart.wall_impact';

    it('pins the profiles', () => {
      expect(shapes(key)).toEqual([
        { id: 'cart', kind: 'instant', minTier: 0, condition: null },
        { id: 'wall_impact', kind: 'instant', minTier: 2, condition: wall },
      ]);
      const a = curatedAbility(B, key);
      expect(a.damage[0]).toMatchObject({ amount: { prop: 'CartDamage' }, hits: { const: 1 } });
      expect(a.damage[1]).toMatchObject({ amount: { prop: 'WallImpactDamage' }, hits: { const: 1 } });
      expect(a.conditions).toEqual([expect.objectContaining({ kind: 'toggle', id: wall, default: false })]);
    });

    it('cart hit at T0 and T1, 50 spirit power', () => {
      // T0: 60 + 0.75 × 50 = 97.5
      expect(abilityRow(B, key, 'cart', { tier: 0, spiritPower: 50 }).perUse).toBeCloseTo(97.5, 6);
      // T1: (60 + 80) + 0.75 × 50 = 177.5
      expect(abilityRow(B, key, 'cart', { tier: 1, spiritPower: 50 }).perUse).toBeCloseTo(177.5, 6);
    });

    it('wall impact only from T2 and only with the toggle on', () => {
      // T2, toggle on: 0 + 90 + 0.6 × 50 = 120
      const on = abilityRow(B, key, 'wall_impact', { tier: 2, spiritPower: 50, conditions: { [wall]: true } });
      expect(on.perUse).toBeCloseTo(120, 6);
      const offRows = abilityRows(B, key, { tier: 2, spiritPower: 50 });
      expect(offRows.find((r) => r.id === `${key}.wall_impact`)?.perUse ?? 0).toBe(0);
      const t1Rows = abilityRows(B, key, { tier: 1, spiritPower: 50, conditions: { [wall]: true } });
      expect(t1Rows.find((r) => r.id === `${key}.wall_impact`)?.perUse ?? 0).toBe(0);
    });
  });

  describe('Hotel Guest', () => {
    const key = 'ability_doorman_hotel';
    const late = 'ability.ability_doorman_hotel.late_checkout';

    it('pins the profiles', () => {
      expect(shapes(key)).toEqual([
        { id: 'damage', kind: 'instant', minTier: 0, condition: null },
        { id: 'late_checkout', kind: 'instant', minTier: 0, condition: late },
      ]);
      expect(curatedAbility(B, key).conditions).toEqual([expect.objectContaining({ kind: 'toggle', id: late, default: false })]);
    });

    it('stay damage and late checkout at T0 and T2, 50 spirit power', () => {
      // T0: 75 + 1 × 50 = 125; late: 125 + 1.5 × 50 = 200
      expect(abilityRow(B, key, 'damage', { tier: 0, spiritPower: 50 }).perUse).toBeCloseTo(125, 6);
      expect(abilityRow(B, key, 'late_checkout', { tier: 0, spiritPower: 50, conditions: { [late]: true } }).perUse).toBeCloseTo(200, 6);
      // T2: (75 + 150) + 50 = 275; late: (125 + 150) + 75 = 350
      expect(abilityRow(B, key, 'damage', { tier: 2, spiritPower: 50 }).perUse).toBeCloseTo(275, 6);
      expect(abilityRow(B, key, 'late_checkout', { tier: 2, spiritPower: 50, conditions: { [late]: true } }).perUse).toBeCloseTo(350, 6);
    });

    it('late checkout is off by default', () => {
      const rows = abilityRows(B, key, { tier: 0, spiritPower: 50 });
      expect(rows.find((r) => r.id === `${key}.late_checkout`)?.perUse ?? 0).toBe(0);
    });
  });

  describe('Singularity', () => {
    const key = 'citadel_ability_self_vacuum';

    it('pins the profiles (channel dot, T3 max-health part, no zone)', () => {
      expect(shapes(key)).toEqual([
        { id: 'channel', kind: 'dot', minTier: 0, condition: null },
        { id: 'max_health', kind: 'percent_health', minTier: 3, condition: null },
      ]);
      const a = curatedAbility(B, key);
      expect(a.damage[0]).toMatchObject({ dps: { prop: 'DPS' }, duration: { prop: 'AbilityChannelTime' }, tickInterval: { prop: 'TickRate' } });
      expect(a.damage[0]).not.toHaveProperty('zone');
      expect(a.damage[1]).toMatchObject({ percentPerSecond: { prop: 'DPSPercentHealth' }, of: 'max', tickInterval: { prop: 'TickRate' } });
    });

    it('T0 channel at 50 spirit power', () => {
      // DPS = 75 + 0.28 × 50 = 89; 2.75 s / 0.25 s = 11 ticks of 89 × 0.25 = 22.25 → 244.75
      const r = abilityRow(B, key, 'channel', { tier: 0, spiritPower: 50 });
      expect(r.perUse).toBeCloseTo(244.75, 6);
      expect(abilityRows(B, key, { tier: 2, spiritPower: 50 }).find((x) => x.id === `${key}.max_health`)?.perUse ?? 0).toBe(0);
    });

    it('T3 channel and max-health ticks at 50 spirit power', () => {
      // channel 2.75 + 0.75 (T2) = 3.5 s → 14 ticks; DPS part 14 × 22.25 = 311.5
      expect(abilityRow(B, key, 'channel', { tier: 3, spiritPower: 50 }).perUse).toBeCloseTo(311.5, 6);
      // 6 %/s × 0.25 s = 1.5 % of 2500 = 37.5 per tick (the page's "1.5% per tick") × 14 = 525
      expect(abilityRow(B, key, 'max_health', { tier: 3, spiritPower: 50 }).perUse).toBeCloseTo(525, 6);
    });
  });

  describe('Burrow', () => {
    const key = 'ability_burrow';

    it('pins the profile (spin dot over SpinDuration, no zone)', () => {
      expect(shapes(key)).toEqual([{ id: 'spin', kind: 'dot', minTier: 0, condition: null }]);
      const d = curatedAbility(B, key).damage[0];
      expect(d).toMatchObject({ dps: { prop: 'DPS' }, duration: { prop: 'SpinDuration' }, tickInterval: { prop: 'TickRate' } });
      expect(d).not.toHaveProperty('zone');
    });

    it('spin at T0 and T1, 50 spirit power', () => {
      // T0: DPS = 65 + 1.339 × 50 = 131.95; 1.5 s / 0.1 s = 15 ticks × 13.195 = 197.925
      expect(abilityRow(B, key, 'spin', { tier: 0, spiritPower: 50 }).perUse).toBeCloseTo(197.925, 6);
      // T1: DPS = 110 + 66.95 = 176.95 → × 1.5 = 265.425
      expect(abilityRow(B, key, 'spin', { tier: 1, spiritPower: 50 }).perUse).toBeCloseTo(265.425, 6);
    });
  });

  describe('Combo', () => {
    const key = 'ability_ult_combo';

    it('pins the profile (continuous channel dot)', () => {
      expect(shapes(key)).toEqual([{ id: 'channel', kind: 'dot', minTier: 0, condition: null }]);
      expect(curatedAbility(B, key).damage[0]).toMatchObject({ dps: { prop: 'DPS' }, duration: { prop: 'AbilityChannelTime' }, tickInterval: null });
    });

    it('channel at T0 and T3, 50 spirit power', () => {
      // T0: (35 + 0.54 × 50) × 2.4 = 62 × 2.4 = 148.8
      expect(abilityRow(B, key, 'channel', { tier: 0, spiritPower: 50 }).perUse).toBeCloseTo(148.8, 6);
      // T3: (70 + (0.54 + 0.36) × 50) × (2.4 + 0.7) = 115 × 3.1 = 356.5
      expect(abilityRow(B, key, 'channel', { tier: 3, spiritPower: 50 }).perUse).toBeCloseTo(356.5, 6);
    });
  });
});
