/**
 * Ability batch 5 (Venator, Rat King, Deadman Danny, Paradox, Wraith). Values from data/dataset.json (Data:AbilityData);
 * target 2500 max health, 0 resists (the helper default), so a spirit hit's final damage is its resolved amount.
 */
import { describe, expect, it } from 'vitest';
import { computeBuild } from '@dbm/engine';
import type { BuildInputDraft, DamageSourceResult } from '@dbm/schema';
import { ABILITY_BATCH_5 } from '../../src/curation/abilities/batch5.ts';
import { abilityRow, abilityRows, curatedAbility, datasetWith } from './ability-helpers.ts';

const B = ABILITY_BATCH_5;

/**
 * Row `id` of ability `key` with only that ability unlocked (at `tier`), 0 boons, no items, a what-if weapon % and spirit
 * power (`extra`), and optional target and combat settings.
 */
function rowWith(
  key: string,
  id: string,
  opts: { tier?: 0 | 1 | 2 | 3; wd?: number; sp?: number; target?: BuildInputDraft['target']; combat?: BuildInputDraft['combat'] } = {},
): DamageSourceResult | undefined {
  const a = curatedAbility(B, key);
  const abilities = ['locked', 'locked', 'locked', 'locked'] as BuildInputDraft['abilities'];
  abilities[a.slot - 1] = opts.tier ?? 0;
  const draft: BuildInputDraft = {
    heroKey: a.heroKey,
    boons: 0,
    abilities,
    items: [],
    extra: { spiritPower: opts.sp ?? 0, weaponDamagePct: opts.wd ?? 0, fireRatePct: 0 },
    ...(opts.target !== undefined ? { target: opts.target } : {}),
    ...(opts.combat !== undefined ? { combat: opts.combat } : {}),
  };
  return computeBuild(datasetWith(B), draft).sources.find((s) => s.id === `${key}.${id}`);
}
const target = (currentHealthPct: number): BuildInputDraft['target'] => ({
  maxHealth: 2500, currentHealthPct, bulletResistPct: 0, spiritResistPct: 0, meleeResistPct: 0, critReductionPct: 0,
});
const headshots = (headshotRate: number): BuildInputDraft['combat'] => ({ distanceMeters: 0, headshotRate, groundStaySeconds: 1.5 });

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
    ['ability_ratking_scrap_grenade', [/R5/, /S16/, /Detonations/]],
    ['ability_ratking_ratnibble', [/R5/, /S12/, /RatsAttached/]],
    ['citadel_ability_chrono_time_wall', [/AE5/, /FriendlyBulletDamageBonus/, /M53/]],
    ['citadel_ability_card_toss', [/S6/, /card generation rate/, /over-counts/]],
    ['citadel_ability_wraith_rapidfire', [/AE4/, /AE5/]],
  ];
  for (const [key, reasons] of cases) {
    it(key, () => {
      const a = curatedAbility(B, key);
      expect(a.modelStatus).toBe('unmodelled');
      expect(a.damage).toEqual([]);
      expect(a.modifiers).toEqual([]);
      for (const r of reasons) expect(a.modelNotes).toMatch(r);
      expect(a.modelNotes).not.toMatch(/AE2\b|\(AE6\)|AE7/);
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
  it('the spirit explosion and its weapon part (bullet, ExplosionBulletDamage)', () => {
    const a = curatedAbility(B, key);
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([
      ['explosion', 'instant', 'spirit', true],
      ['explosion_bullet', 'instant', 'bullet', true],
    ]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'ExplosionDamage' }, hits: { const: 1 } });
    expect(a.damage[1]).toMatchObject({
      amount: { prop: 'ExplosionBulletDamage' }, hits: { const: 1 }, canCrit: false, falloff: false, additiveAmpsApply: false,
      assumptions: ['A153', 'A158'],
    });
    expect(a.modelNotes).not.toMatch(/AE2/);
  });
  it('T0 at 100 SP: 70 + 1.5 x 100 = 220; T3: (70 + 120) + 150 = 340', () => {
    expect(abilityRow(B, key, 'explosion', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(220, 6);
    expect(abilityRow(B, key, 'explosion', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(340, 6);
  });
  it('weapon part: 70 at 0 weapon %; at weapon 50%: 70 + 1.4 x 50 = 140, approximate with A158', () => {
    expect(rowWith(key, 'explosion_bullet', { tier: 3 })!.perUse).toBeCloseTo(70, 9);
    const r = rowWith(key, 'explosion_bullet', { wd: 50 })!;
    expect(r.perUse).toBeCloseTo(140, 9);
    expect(r.approximate).toBe(true);
    expect(r.assumptions).toContain('A158');
  });
});

describe('Jettison Fuel (Deadman Danny, rev 246578)', () => {
  const key = 'ability_deadpack_flamethrower';
  it('the bullet spray (a dot, no channel) and the spirit backblast', () => {
    const a = curatedAbility(B, key);
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([
      ['spray', 'dot', 'bullet', true],
      ['backblast', 'instant', 'spirit', true],
    ]);
    expect(a.damage[0]).toMatchObject({
      dps: { prop: 'DPS' }, duration: { prop: 'AbilityDuration' }, tickInterval: { prop: 'TickRate' }, canCrit: false, additiveAmpsApply: false,
    });
    expect(a.damage[0]).not.toHaveProperty('channel');
    expect(a.damage[0]).not.toHaveProperty('zone');
    expect(a.damage[1]).toMatchObject({ amount: { prop: 'ScorchDamage' }, hits: { const: 1 } });
    expect(a.modelNotes).not.toMatch(/AE2/);
    expect(a.modelNotes).toMatch(/AE5/);
  });
  it('T0 at 100 SP: 35 + 0.95 x 100 = 130; T2: (35 + 60) + 95 = 190', () => {
    expect(abilityRow(B, key, 'backblast', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(130, 6);
    expect(abilityRow(B, key, 'backblast', { tier: 2, spiritPower: 100 }).perUse).toBeCloseTo(190, 6);
  });
  it('spray: 30 per second x 2 s = 60 at 0 weapon %; at weapon 50%: (30 + 0.8 x 50) = 70 per second, 20 ticks of 7 = 140', () => {
    expect(rowWith(key, 'spray', { tier: 3 })!.perUse).toBeCloseTo(60, 9);
    const r = rowWith(key, 'spray', { wd: 50 })!;
    expect(r.perSecond).toBeCloseTo(70, 9);
    expect(r.perHit.final).toBeCloseTo(7, 9);
    expect(r.perUse).toBeCloseTo(140, 9);
  });
});

describe('Close The Deal (Deadman Danny, rev 246578)', () => {
  const key = 'ability_deadpack_ultimate';
  const COND = 'ability.ability_deadpack_ultimate.low_health';
  it('impact with a +BonusDamagePercent bonus under LowHealthEnemyThresholdPct; the fall stays out (S12)', () => {
    const a = curatedAbility(B, key);
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([['impact', 'instant', 'spirit', true]]);
    expect(a.damage[0]).toMatchObject({
      amount: { prop: 'Damage' }, hits: { const: 1 },
      multipliers: [{ pct: { prop: 'BonusDamagePercent' }, condition: COND, minTier: 0 }],
    });
    expect(a.conditions).toEqual([
      { kind: 'context', id: COND, label: expect.any(String), source: 'targetHealthPct', op: 'lt', threshold: { prop: 'LowHealthEnemyThresholdPct' } },
    ]);
    expect(a.modelNotes).toMatch(/falling damage.*S12/);
    expect(a.modelNotes).not.toMatch(/AE7/);
  });
  it('T0 at 100 SP: 70 + 1 x 100 = 170; T1: (70 + 90) + 100 = 260 (full health: no bonus)', () => {
    expect(abilityRow(B, key, 'impact', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(170, 6);
    expect(abilityRow(B, key, 'impact', { tier: 1, spiritPower: 100 }).perUse).toBeCloseTo(260, 6);
  });
  it('under 50% health: x 1.55 (T3, SP 100: 260 x 1.55 = 403); at exactly 50%: 260', () => {
    expect(rowWith(key, 'impact', { tier: 3, sp: 100, target: target(49) })!.perUse).toBeCloseTo(403, 9);
    expect(rowWith(key, 'impact', { tier: 3, sp: 100, target: target(50) })!.perUse).toBeCloseTo(260, 9);
  });
});

describe('Paradoxical Swap (Paradox, rev 244420)', () => {
  const key = 'citadel_ability_chrono_swap';
  it('one spirit hit of SwapDamage; T3 max-health damage named as not counted (S11)', () => {
    const a = curatedAbility(B, key);
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([['swap', 'instant', 'spirit', true]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'SwapDamage' }, hits: { const: 1 } });
    expect(a.modelNotes).toMatch(/MaxHealthDamage.*S11/);
  });
  it('T0 at 100 SP: 150 + 1.1 x 100 = 260 (unchanged at T3: the T3 delta is MaxHealthDamage)', () => {
    expect(abilityRow(B, key, 'swap', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(260, 6);
    expect(abilityRow(B, key, 'swap', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(260, 6);
  });
});

describe('Gutshot (Venator, rev 246620)', () => {
  const key = 'ability_priest_knockback';
  const WALL = 'ability.ability_priest_knockback.near_wall';
  it('a bullet blast, and the near-wall bonus behind a default-off toggle', () => {
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.condition, d.approximate])).toEqual([
      ['blast', 'instant', 'bullet', null, true],
      ['wall', 'instant', 'bullet', WALL, true],
    ]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'Damage' }, hits: { const: 1 }, canCrit: false, falloff: false, additiveAmpsApply: false });
    expect(a.damage[1]).toMatchObject({ amount: { prop: 'BonusDamage' }, hits: { const: 1 }, assumptions: ['A137', 'A158'] });
    expect(a.conditions).toEqual([{ kind: 'toggle', id: WALL, label: expect.any(String), default: false }]);
    expect(a.modelNotes).toMatch(/Not counted: the T3 blessed heavy melee/);
  });
  it('T1 at weapon 50%: (60 + 25) + 0.7 x 50 = 120; the wall bonus off by default, on: 30 + 0.8 x 50 = 70', () => {
    expect(rowWith(key, 'blast', { tier: 1, wd: 50 })!.perUse).toBeCloseTo(120, 9);
    expect(rowWith(key, 'wall', { tier: 1, wd: 50 })?.perUse ?? 0).toBe(0);
    const on = abilityRows(B, key, { tier: 1, conditions: { [WALL]: true } });
    expect(on.find((r) => r.id === `${key}.wall`)?.perUse).toBeCloseTo(30, 9); // 0 weapon %: the base 30
  });
});

describe('Ira Domini (Venator, rev 246620)', () => {
  const key = 'ability_priest_weaponswap';
  const EXEC = 'ability.ability_priest_weaponswap.execute_range';
  it('stakes (bullet, 30% crit), the blessed bonus (pure; all stakes at T3) and the execute (pure, % of max health)', () => {
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.minTier, d.condition])).toEqual([
      ['stakes', 'instant', 'bullet', 0, null],
      ['blessed', 'instant', 'pure', 0, null],
      ['blessed_all', 'instant', 'pure', 3, null],
      ['execute', 'instant', 'pure', 0, EXEC],
    ]);
    expect(a.damage[0]).toMatchObject({
      amount: { prop: 'Damage' }, hits: { prop: 'StakeCount' }, canCrit: true, critBonusPct: { const: 30 }, falloff: false, additiveAmpsApply: false,
    });
    expect(a.damage[1]).toMatchObject({ amount: { prop: 'BonusDamage' }, hits: { const: 1 } });
    // T3 blesses the other StakeCount - 1 stakes: the literal 2 holds only while StakeCount is 3
    expect(a.damage[2]).toMatchObject({ amount: { prop: 'BonusDamage' }, hits: { const: 2 } });
    expect(a.props.StakeCount!.value).toEqual({ base: 3, scales: [] });
    expect(a.upgrades.some((u) => 'StakeCount' in u.deltas)).toBe(false);
    expect(a.upgrades.find((u) => u.tier === 3)!.deltas).toHaveProperty('AllStakesBlessed');
    expect(a.damage[3]).toMatchObject({
      amount: { const: 0 }, hits: { const: 1 }, ignoresResist: true, ignoresAmps: true,
      amountPctOfHealth: { percent: { prop: 'ExecuteThreshold' }, of: 'max' },
    });
    expect(a.conditions).toEqual([
      { kind: 'context', id: EXEC, label: expect.any(String), source: 'targetHealthPct', op: 'lte', threshold: { prop: 'ExecuteThreshold' } },
    ]);
  });
  it('S20: the stakes row locks the gun for 1 + 2 x 0.8 + 1 = 3.6 s per cast (page literals, A157, A167); no other row does', () => {
    const a = curatedAbility(B, key);
    // about 1 s swap in, two 0.8 s stake reloads between the StakeCount (3) shots, about 1 s swap back (rev 246620)
    expect(a.damage[0]).toMatchObject({ channel: { duration: { const: 3.6 } }, assumptions: ['A138', 'A157', 'A158', 'A167'] });
    expect(1 + (3 - 1) * 0.8 + 1).toBeCloseTo(3.6, 12);
    for (const d of a.damage.slice(1)) expect(d).not.toHaveProperty('channel');
    expect(a.modelNotes).toMatch(/S20/);
  });
  it('T0, 0 boons, weapon 50%: stakes 3 x (120 + 1.5 x 50) = 585; blessed 95; no execute at full health', () => {
    const stakes = rowWith(key, 'stakes', { wd: 50 })!;
    expect(stakes.perHit.final).toBeCloseTo(195, 9);
    expect(stakes.hitsPerUse).toBe(3);
    expect(stakes.perUse).toBeCloseTo(585, 9);
    expect(stakes.assumptions).toContain('A158');
    expect(rowWith(key, 'blessed', { wd: 50 })!.perUse).toBeCloseTo(95, 9);
    expect(rowWith(key, 'blessed_all', { wd: 50 })?.perUse ?? 0).toBe(0);
    expect(rowWith(key, 'execute')?.perUse ?? 0).toBe(0);
  });
  it('headshot rate 50%: each stake x (1 + 0.5 x 0.30) = 195 x 1.15 = 224.25', () => {
    expect(rowWith(key, 'stakes', { wd: 50, combat: headshots(0.5) })!.perHit.final).toBeCloseTo(224.25, 9);
  });
  it('T3, 0 boons: blessed (95 + 65) on every stake: 160 + 2 x 160 = 480', () => {
    expect(rowWith(key, 'blessed', { tier: 3 })!.perUse).toBeCloseTo(160, 9);
    expect(rowWith(key, 'blessed_all', { tier: 3 })!.perUse).toBeCloseTo(320, 9);
  });
  it('execute: at 8% of 2500 health, 8% of max = 200 pure; at 9%: nothing; resist does not apply', () => {
    expect(rowWith(key, 'execute', { target: target(8) })!.perUse).toBeCloseTo(200, 9);
    expect(rowWith(key, 'execute', { target: target(9) })?.perUse ?? 0).toBe(0);
    const resisted = { ...target(5)!, bulletResistPct: 40, spiritResistPct: 40 };
    expect(rowWith(key, 'execute', { target: resisted })!.perUse).toBeCloseTo(200, 9);
  });
});

describe('Kinetic Carbine (Paradox, rev 244420)', () => {
  const key = 'citadel_ability_chrono_kinetic_carbine';
  it('one uncharged spirit shot (MinBonusBulletDamage) that crits for HeadshotBonus %', () => {
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(a.damage.map((d) => [d.id, d.kind, d.damageType, d.approximate])).toEqual([['shot', 'instant', 'spirit', true]]);
    expect(a.damage[0]).toMatchObject({
      amount: { prop: 'MinBonusBulletDamage' }, hits: { const: 1 }, canCrit: true, critBonusPct: { prop: 'HeadshotBonus' },
      assumptions: ['A144', 'A159'],
    });
    expect(a.damage[0]).not.toHaveProperty('channel');
    expect(a.modelNotes).toMatch(/Not counted: charging/);
  });
  it('T3, 0 boons, SP 100: bullet 7.07 x burst 5 x 1.1 = 38.885 (spirit power does not enter)', () => {
    const r = abilityRow(B, key, 'shot', { tier: 3, spiritPower: 100 });
    expect(r.perUse).toBeCloseTo(38.885, 9);
    expect(r.assumptions).toContain('A159');
  });
  it('weapon 50%: 7.07 x 1.5 x 5 x 1.1 = 58.3275; all headshots: x 1.14 = 66.49335', () => {
    expect(rowWith(key, 'shot', { wd: 50 })!.perUse).toBeCloseTo(58.3275, 9);
    expect(rowWith(key, 'shot', { wd: 50, combat: headshots(1) })!.perUse).toBeCloseTo(66.49335, 9);
  });
});
