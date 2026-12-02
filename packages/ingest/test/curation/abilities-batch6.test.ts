/**
 * Ability curation batch 6 (Violet, Abrams, Haze, Vindicta, Grey Talon, Lash, Mina, Warden, Ivy).
 *
 * Every expected number is worked by hand from data/dataset.json's props (base + coef x spirit power, upgrade deltas added),
 * shown in the comment above the assertion. The target is the helper default: 0 resists, no amps. Tick counts follow A5
 * (ticks = floor(duration / interval)).
 */
import { describe, expect, it } from 'vitest';
import { ABILITY_BATCH_6 } from '../../src/curation/abilities/batch6.ts';
import { abilityRow, abilityRows, curatedAbility } from './ability-helpers.ts';

const B = ABILITY_BATCH_6;

const CURATED: Record<string, string[]> = {
  ability_artist_homingbrush: ['splash'],
  ability_artist_tether: ['sketch', 'finish'],
  citadel_ability_bull_charge: ['damage'],
  ability_guided_arrow: ['damage'],
  citadel_ability_lash_down_strike: ['stomp'],
  ability_warden_crowd_control: ['damage'],
  ability_warden_riot_protocol: ['pulses'],
  citadel_ability_tengu_airlift: ['explosion'],
  citadel_ability_hornet_snipe: ['shot'],
};

/** Unmodelled abilities and a phrase (or AE number) their modelNotes must name. */
const UNMODELLED: Record<string, RegExp[]> = {
  ability_artist_rollingprojectile: [/MinDamage/, /R5/, /AE5/],
  ability_stacking_damage: [/DamageBonusFixedPerStack/, /AE5/, /AE9/, /AE2/],
  ability_bullet_flurry: [/AE3/, /AE5/],
  citadel_ability_hornet_leap: [/MagicDamagePerBullet/, /AE4/],
  ability_power_jump: [/Buff only/, /WeaponDamageBonus/, /AE5/],
  citadel_ability_lash: [/Buff only/, /WeaponDamageBonus/, /AE5/],
  ability_vampirebat_lovebites: [/MagicDamagePerBullet/, /do not exist in the engine/, /AE9/, /AE5/],
};

describe('batch 6: registry', () => {
  it('holds exactly the 16 batch-6 abilities', () => {
    expect(Object.keys(B).sort()).toEqual([...Object.keys(CURATED), ...Object.keys(UNMODELLED)].sort());
  });

  it('no ability carries modifiers or conditions in Stage 1', () => {
    for (const [key, c] of Object.entries(B)) {
      expect(c.modifiers, key).toEqual([]);
      expect(c.conditions, key).toEqual([]);
    }
  });

  it('a profile that lists assumptions is marked approximate', () => {
    for (const [key, c] of Object.entries(B)) {
      for (const d of c.damage) if (d.assumptions.length > 0) expect(d.approximate, `${key}.${d.id}`).toBe(true);
    }
  });
});

describe('batch 6: unmodelled (R3, R4)', () => {
  for (const [key, needles] of Object.entries(UNMODELLED)) {
    it(`${key} is unmodelled with no rows and names why`, () => {
      const a = curatedAbility(B, key);
      expect(a.modelStatus).toBe('unmodelled');
      expect(a.damage).toEqual([]);
      expect(a.modifiers).toEqual([]);
      for (const n of needles) expect(a.modelNotes ?? '').toMatch(n);
      expect(abilityRows(B, key, { tier: 3, spiritPower: 100 })).toEqual([]);
    });
  }
});

describe('batch 6: curated profiles', () => {
  for (const [key, ids] of Object.entries(CURATED)) {
    it(`${key} is curated with profiles ${ids.join(', ')}`, () => {
      const a = curatedAbility(B, key);
      expect(a.modelStatus).toBe('curated');
      expect(a.damage.map((d) => d.id)).toEqual(ids);
      for (const d of a.damage) {
        expect(d.damageType).toBe('spirit');
        expect('zone' in d && d.zone).toBeFalsy(); // none of these is a ground area (R7)
      }
      expect(a.modelNotes ?? '').toMatch(/Counted:/);
    });
  }
});

describe('Living Ink (Violet, rev 245413)', () => {
  const key = 'ability_artist_homingbrush';
  it('splash: Damage x MaxShots', () => {
    expect(curatedAbility(B, key).damage[0]).toMatchObject({ kind: 'instant', amount: { prop: 'Damage' }, hits: { prop: 'MaxShots' }, approximate: true });
  });
  it('T0, SP 100: (35 + 0.7 x 100) = 105 per bullet, x 3 = 315', () => {
    const r = abilityRow(B, key, 'splash', { tier: 0, spiritPower: 100 });
    expect(r.perHit.final).toBeCloseTo(105, 6);
    expect(r.hitsPerUse).toBe(3);
    expect(r.perUse).toBeCloseTo(315, 6);
  });
  it('T3, SP 100: (35 + (0.7 + 0.4) x 100) = 145 per bullet, x 3 = 435', () => {
    expect(abilityRow(B, key, 'splash', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(435, 6);
  });
  it('notes the weapon part (AE3), the T2 buff (AE5) and charges (AE6)', () => {
    expect(curatedAbility(B, key).modelNotes).toMatch(/Not counted:.*AE3.*AE5.*AE6/s);
  });
});

describe('Still Life (Violet, rev 245413)', () => {
  const key = 'ability_artist_tether';
  it('a channel dot over AbilityChannelTime ticking every TickInterval, then the Damage hit', () => {
    const [dot, hit] = curatedAbility(B, key).damage;
    expect(dot).toMatchObject({ kind: 'dot', dps: { prop: 'DPS' }, duration: { prop: 'AbilityChannelTime' }, tickInterval: { prop: 'TickInterval' } });
    expect(hit).toMatchObject({ kind: 'instant', amount: { prop: 'Damage' }, hits: { const: 1 } });
  });
  it('T0, SP 50: DPS 30 + 0.7 x 50 = 65; floor(2.6 / 0.15) = 17 ticks of 65 x 0.15 = 9.75, total 165.75', () => {
    const r = abilityRow(B, key, 'sketch', { tier: 0, spiritPower: 50 });
    expect(r.perSecond).toBeCloseTo(65, 6);
    expect(r.perHit.final).toBeCloseTo(9.75, 6);
    expect(r.hitsPerUse).toBe(17);
    expect(r.perUse).toBeCloseTo(165.75, 6);
  });
  it('T0, SP 50: completion hit 60 + 1.4 x 50 = 130', () => {
    expect(abilityRow(B, key, 'finish', { tier: 0, spiritPower: 50 }).perUse).toBeCloseTo(130, 6);
  });
});

describe('Shoulder Charge (Abrams, rev 244399)', () => {
  const key = 'citadel_ability_bull_charge';
  it('T3, SP 100: 30 + 1.4 x 100 = 170 (the T3 weapon buff is not counted)', () => {
    expect(curatedAbility(B, key).damage[0]).toMatchObject({ kind: 'instant', amount: { prop: 'Damage' }, approximate: true });
    expect(abilityRow(B, key, 'damage', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(170, 6);
    expect(curatedAbility(B, key).modelNotes).toMatch(/WeaponDamageBonus.*AE5/s);
  });
});

describe('Guided Owl (Grey Talon, rev 247463)', () => {
  const key = 'ability_guided_arrow';
  it('T1, SP 100: 230 + 85 + 0.93744 x 100 = 408.744', () => {
    expect(curatedAbility(B, key).damage[0]).toMatchObject({ kind: 'instant', amount: { prop: 'Damage' } });
    expect(abilityRow(B, key, 'damage', { tier: 1, spiritPower: 100 }).perUse).toBeCloseTo(408.744, 6);
  });
  it('notes the T3 execute (AE10)', () => {
    expect(curatedAbility(B, key).modelNotes).toMatch(/execute.*AE10/s);
  });
});

describe('Ground Strike (Lash, rev 244414)', () => {
  const key = 'citadel_ability_lash_down_strike';
  it('T3, SP 100: stomp 60 + 0.7905 x 100 = 139.05 (no per-meter dive bonus)', () => {
    expect(curatedAbility(B, key).damage).toHaveLength(1);
    expect(curatedAbility(B, key).damage[0]).toMatchObject({ kind: 'instant', amount: { prop: 'StompDamage' }, approximate: true });
    expect(abilityRow(B, key, 'stomp', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(139.05, 6);
    expect(curatedAbility(B, key).modelNotes).toMatch(/StompDamagePerMeterPrimary/);
  });
});

describe('Alchemical Flask (Warden, rev 244432)', () => {
  const key = 'ability_warden_crowd_control';
  it('T2, SP 100: 60 + 35 + 0.63 x 100 = 158', () => {
    expect(curatedAbility(B, key).damage[0]).toMatchObject({ kind: 'instant', amount: { prop: 'Damage' } });
    expect(abilityRow(B, key, 'damage', { tier: 2, spiritPower: 100 }).perUse).toBeCloseTo(158, 6);
  });
});

describe('Last Stand (Warden, rev 244432)', () => {
  const key = 'ability_warden_riot_protocol';
  it('a dot of PulseDPS every PulseInterval for AbilityDuration', () => {
    expect(curatedAbility(B, key).damage[0]).toMatchObject({
      kind: 'dot', dps: { prop: 'PulseDPS' }, duration: { prop: 'AbilityDuration' }, tickInterval: { prop: 'PulseInterval' },
    });
  });
  it('T0, SP 20: DPS 65 + 1.3 x 20 = 91; floor(6 / 0.5) = 12 pulses of 45.5, total 546', () => {
    const r = abilityRow(B, key, 'pulses', { tier: 0, spiritPower: 20 });
    expect(r.perHit.final).toBeCloseTo(45.5, 6);
    expect(r.hitsPerUse).toBe(12);
    expect(r.perUse).toBeCloseTo(546, 6);
  });
  it('T3, SP 20: DPS 65 + 40 + 26 = 131; 10 s = 20 pulses of 65.5, total 1310', () => {
    const r = abilityRow(B, key, 'pulses', { tier: 3, spiritPower: 20 });
    expect(r.hitsPerUse).toBe(20);
    expect(r.perUse).toBeCloseTo(1310, 6);
  });
});

describe('Air Drop (Ivy, rev 244439)', () => {
  const key = 'citadel_ability_tengu_airlift';
  it('T0, SP 100: 115 + 0.7 x 100 = 185', () => {
    expect(curatedAbility(B, key).damage[0]).toMatchObject({ kind: 'instant', amount: { prop: 'ExplodeDamage' } });
    expect(abilityRow(B, key, 'explosion', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(185, 6);
  });
  it('T3, SP 100: 115 + (0.7 + 1.5) x 100 = 335', () => {
    expect(abilityRow(B, key, 'explosion', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(335, 6);
  });
  it('notes the outgoing damage buff (AE5)', () => {
    expect(curatedAbility(B, key).modelNotes).toMatch(/AirDropOutgoingDamagePercent.*AE5/s);
  });
});

describe('Assassinate (Vindicta, rev 244428)', () => {
  const key = 'citadel_ability_hornet_snipe';
  it('one spirit hit of Damage, no falloff, full charge (A139)', () => {
    expect(curatedAbility(B, key).damage[0]).toMatchObject({
      kind: 'instant', amount: { prop: 'Damage' }, hits: { const: 1 }, falloff: false, approximate: true, assumptions: ['A139'],
    });
  });
  it('T0, SP 100: 90 + 0.93 x 100 = 183', () => {
    expect(abilityRow(B, key, 'shot', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(183, 6);
  });
  it('notes the low-health bonus (AE7/AE8), HeadshotBonus, charges (AE6) and kill stacks (AE5)', () => {
    expect(curatedAbility(B, key).modelNotes).toMatch(/LowHealthEnemyDamageBonus.*AE7\/AE8.*HeadshotBonus.*AE6.*AE5/s);
  });
});

describe('Alchemical Flask and Guided Owl flags', () => {
  it('the flask names parts not counted, so it is approximate (R2)', () => {
    expect(curatedAbility(B, 'ability_warden_crowd_control').damage[0]!.approximate).toBe(true);
  });
  it('Guided Owl cites only the cast-time lock on its row (A157; A141 only covers the uncounted kill stacks)', () => {
    expect(curatedAbility(B, 'ability_guided_arrow').damage[0]!.assumptions).toEqual(['A157']);
    expect(curatedAbility(B, 'ability_guided_arrow').modelNotes).toMatch(/A141/);
  });
});
