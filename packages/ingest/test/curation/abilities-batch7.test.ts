/**
 * Ability batch 7 (R9): the mis-modelled `auto` abilities that today's engine can fix. Pins each curated profile's kind and
 * props, and one or more hand-computed numbers. Target: 2500 max health, 100% current, 0 resists (helper defaults).
 */
import { describe, expect, it } from 'vitest';
import { ABILITY_BATCH_7 as B } from '../../src/curation/abilities/batch7.ts';
import { abilityRow, abilityRows, curatedAbility } from './ability-helpers.ts';

describe('ability batch 7', () => {
  it('curates the three Stage 1 fixes and Rake (Stage 2, S10)', () => {
    expect(Object.keys(B).sort()).toEqual([
      'ability_baba_hexing_brew',
      'ability_vampirebat_steallife',
      'citadel_ability_chrono_pulse_grenade',
      'citadel_ability_hornet_sting',
    ]);
  });

  describe('Rake (Mina, rev 245411)', () => {
    const key = 'ability_vampirebat_steallife';

    it('restates the auto hit and adds MissingHealthDamagePercentage% of missing health, spirit', () => {
      const a = curatedAbility(B, key);
      expect(a.modelStatus).toBe('curated');
      expect(a.chargesStack).toBeUndefined();
      expect(a.damage.map((d) => [d.id, d.kind])).toEqual([
        ['damage', 'instant'],
        ['missing_health', 'instant'],
      ]);
      expect(a.damage[0]).toMatchObject({ amount: { prop: 'Damage' }, hits: { const: 1 }, damageType: 'spirit', falloff: false, canCrit: false, minTier: 0 });
      expect(a.damage[1]).toMatchObject({
        amount: { const: 0 },
        hits: { const: 1 },
        damageType: 'spirit',
        falloff: false,
        canCrit: false,
        minTier: 0,
        condition: null,
        approximate: true,
        amountPctOfHealth: { percent: { prop: 'MissingHealthDamagePercentage' }, of: 'missing' },
      });
      expect(a.modelNotes).toMatch(/Counted:.*missing health.*Not counted:/s);
    });

    it('T3, 100 spirit power, default 100% target health: slash 220, missing-health part 0', () => {
      // Damage = 60 + 60 (T1) + 1 x 100 = 220; missing health 0
      expect(abilityRow(B, key, 'damage', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(220, 9);
      expect(abilityRows(B, key, { tier: 3, spiritPower: 100 }).find((r) => r.id === `${key}.missing_health`)?.perUse ?? 0).toBe(0);
    });

    it('T3, 100 spirit power, target at 40% of 2500: missing part (6 + 7)% x 1500 = 195', () => {
      const r = abilityRow(B, key, 'missing_health', { tier: 3, spiritPower: 100, target: { maxHealth: 2500, currentHealthPct: 40 } });
      expect(r.perUse).toBeCloseTo(195, 9);
    });

    it('T0, 0 spirit power, target at 40% with 30% spirit resist: 60 x 0.7 = 42 and 6% x 1500 x 0.7 = 63', () => {
      const target = { maxHealth: 2500, currentHealthPct: 40, spiritResistPct: 30 };
      expect(abilityRow(B, key, 'damage', { tier: 0, spiritPower: 0, target }).perUse).toBeCloseTo(42, 9);
      expect(abilityRow(B, key, 'missing_health', { tier: 0, spiritPower: 0, target }).perUse).toBeCloseTo(63, 9);
    });
  });

  describe('Pulse Grenade', () => {
    const key = 'citadel_ability_chrono_pulse_grenade';

    it('is one zone pulse of PulseDamage every PulseInterval for AbilityDuration', () => {
      const a = curatedAbility(B, key);
      expect(a.modelStatus).toBe('curated');
      expect(a.damage).toHaveLength(1);
      expect(a.damage[0]).toMatchObject({
        id: 'pulses',
        kind: 'pulse',
        minTier: 0,
        damageType: 'spirit',
        approximate: true,
        zone: true,
        perPulse: { prop: 'PulseDamage' },
        interval: { prop: 'PulseInterval' },
        duration: { prop: 'AbilityDuration' },
      });
      expect(a.modelNotes).toContain('Not counted:');
      expect(a.modelNotes).toContain('(AE5)');
    });

    it('T0, 0 spirit power, target stays 30 s: 4 pulses of 35', () => {
      // floor(3.2 / 0.8) = 4 pulses; 4 × 35 = 140
      const r = abilityRow(B, key, 'pulses', { tier: 0, spiritPower: 0, combat: { groundStaySeconds: 30 } });
      expect(r.hitsPerUse).toBe(4);
      expect(r.perUse).toBeCloseTo(140, 9);
    });

    it('T0, 0 spirit power, default 1.5 s in the area: 2 pulses', () => {
      // M42: floor(1.5 / 0.8) + 1 = 2 pulses; 2 × 35 = 70
      const r = abilityRow(B, key, 'pulses', { tier: 0, spiritPower: 0 });
      expect(r.hitsPerUse).toBe(2);
      expect(r.perUse).toBeCloseTo(70, 9);
    });

    it('T3, 100 spirit power, target stays 30 s: 6 pulses of 135', () => {
      // PulseDamage = 35 + 20 (T2) + (0.3 + 0.5) × 100 = 135; duration 3.2 + 1.6 = 4.8 s, floor(4.8 / 0.8) = 6; 6 × 135 = 810
      const r = abilityRow(B, key, 'pulses', { tier: 3, spiritPower: 100, combat: { groundStaySeconds: 30 } });
      expect(r.perHit.final).toBeCloseTo(135, 9);
      expect(r.hitsPerUse).toBe(6);
      expect(r.perUse).toBeCloseTo(810, 9);
    });
  });

  describe("Baba's Brew", () => {
    const key = 'ability_baba_hexing_brew';
    const toggle = 'ability.ability_baba_hexing_brew.burn_brew';

    it('is the burn DoT behind a default-on toggle', () => {
      const a = curatedAbility(B, key);
      expect(a.damage).toHaveLength(1);
      expect(a.damage[0]).toMatchObject({
        id: 'burn',
        kind: 'dot',
        condition: toggle,
        minTier: 0,
        approximate: true,
        dps: { prop: 'DamagePerSecond' },
        duration: { prop: 'BurnDuration' },
        tickInterval: null,
      });
      expect('zone' in a.damage[0]!).toBe(false);
      expect(a.conditions).toEqual([expect.objectContaining({ kind: 'toggle', id: toggle, default: true })]);
    });

    it('T0, 50 spirit power, toggle on (default): 148', () => {
      // DamagePerSecond = 12 + 0.13 × 50 = 18.5; continuous for 8 s: 18.5 × 8 = 148
      const r = abilityRow(B, key, 'burn', { tier: 0, spiritPower: 50 });
      expect(r.perSecond).toBeCloseTo(18.5, 9);
      expect(r.perUse).toBeCloseTo(148, 9);
    });

    it('toggle off: no damage', () => {
      expect(abilityRows(B, key, { tier: 0, spiritPower: 50, conditions: { [toggle]: false } })).toEqual([]);
    });
  });

  describe('Crow Familiar', () => {
    const key = 'citadel_ability_hornet_sting';

    it('keeps the impact hit and adds a compounding current-health bleed', () => {
      const a = curatedAbility(B, key);
      expect(a.damage.map((d) => [d.id, d.kind])).toEqual([
        ['impact_damage', 'instant'],
        ['bleed', 'percent_health'],
      ]);
      expect(a.damage[0]).toMatchObject({ amount: { prop: 'ImpactDamage' }, hits: { const: 1 }, minTier: 0 });
      expect(a.damage[1]).toMatchObject({
        minTier: 0,
        approximate: true,
        percentPerSecond: { prop: 'DotHealthPercent' },
        of: 'current',
        duration: { prop: 'DebuffDuration' },
        tickInterval: { prop: 'TickRate' },
        compounding: true,
      });
    });

    it('T0, 0 spirit power: impact 40, bleed 2500 × (1 − 0.978^5)', () => {
      // impact: 40 + 0.744 × 0 = 40
      // bleed: 5 ticks of 2.2% of the health left: 2500 × (1 − 0.978^5) = 2500 × (1 − 0.8947346861) = 263.1632846
      expect(abilityRow(B, key, 'impact_damage', { tier: 0, spiritPower: 0 }).perUse).toBeCloseTo(40, 9);
      const bleed = abilityRow(B, key, 'bleed', { tier: 0, spiritPower: 0 });
      expect(bleed.hitsPerUse).toBe(5);
      expect(bleed.perUse).toBeCloseTo(263.1632846, 6);
    });

    it('T3, 40 spirit power: impact 69.76, bleed 2500 × (1 − 0.973^7)', () => {
      // impact: 40 + 0.744 × 40 = 69.76
      // bleed: 2.2 + 0.5 (T2) = 2.7%, 5 + 2 (T3) = 7 ticks: 2500 × (1 − 0.973^7) = 2500 × (1 − 0.8256384) = 435.904
      expect(abilityRow(B, key, 'impact_damage', { tier: 3, spiritPower: 40 }).perUse).toBeCloseTo(69.76, 9);
      const bleed = abilityRow(B, key, 'bleed', { tier: 3, spiritPower: 40 });
      expect(bleed.hitsPerUse).toBe(7);
      expect(bleed.perUse).toBeCloseTo(435.904, 2);
    });
  });
});
