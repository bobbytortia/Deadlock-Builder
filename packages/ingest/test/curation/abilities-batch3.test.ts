/**
 * Ability batch 3 (Baba, Rem, Victor, Apollo, Graves, Nurse Harrow, Mirage, Celeste): profile ids and kinds, one
 * hand-computed number per curated ability, and the status and reason of every unmodelled one.
 * Values come from data/dataset.json; spirit power is the build total, target 0 resists (see ability-helpers.ts).
 */
import { describe, expect, it } from 'vitest';
import { ABILITY_BATCH_3 } from '../../src/curation/abilities/batch3.ts';
import { abilityCastTimes, fightDamage } from '@dbm/engine';
import { abilityRow, abilityRows, curatedAbility, datasetWith } from './ability-helpers.ts';

const B = ABILITY_BATCH_3;
const kinds = (key: string) => curatedAbility(B, key).damage.map((d) => [d.id, d.kind, d.minTier]);

describe('batch 3: curated abilities', () => {
  it('Threadsap: one flat burst; bullet bonus and stolen spirit named as not counted; charges counted (M53)', () => {
    const key = 'ability_baba_bubbling_brew';
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(kinds(key)).toEqual([['burst', 'instant', 0]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'Damage' }, hits: { const: 1 }, approximate: true });
    expect(a.modelNotes).toMatch(/MagicDamagePerBullet.*\(AE4\)/);
    expect(a.modelNotes).toMatch(/\(AE5\)/);
    expect(a.modelNotes).not.toMatch(/AE6|R8/);
    expect(a.modelNotes).toMatch(/Charges \(M53\): T3 makes it 2 charges/);
    // Damage = 50 flat, no spirit scale: 50 at any spirit power, T3 included
    expect(abilityRow(B, key, 'burst', { tier: 3, spiritPower: 120 }).perUse).toBeCloseTo(50, 6);
  });

  it('Threadsap T3: 2 charges 6 s apart (cooldown 26 - 12 = 14 s): 2 bursts in a 10 s fight, at 0 and 6 s (M53)', () => {
    const key = 'ability_baba_bubbling_brew';
    const row = abilityRow(B, key, 'burst', { tier: 3 });
    expect(row.charges).toEqual({ count: 2, gapSeconds: 6 });
    expect(abilityCastTimes(row.cooldownSeconds, 10, row.charges ?? null)).toEqual([0, 6]);
    const fight = fightDamage(datasetWith(B), { heroKey: 'hero_baba', boons: 0, abilities: [3, 'locked', 'locked', 'locked'], items: [] }, 10);
    expect(fight.bySource[`${key}.burst`]! / row.perUse!).toBeCloseTo(2, 9);
    // T2: one charge, one burst in 10 s
    const t2 = abilityRow(B, key, 'burst', { tier: 2 });
    expect(abilityCastTimes(t2.cooldownSeconds, 10, t2.charges ?? null)).toEqual([0]);
  });

  it('Granny Long Legs: one heavy-melee ground pound per cast', () => {
    const key = 'ability_baba_bench_run';
    expect(kinds(key)).toEqual([['ground_pound', 'instant', 0]]);
    expect(curatedAbility(B, key).damage[0]).toMatchObject({ amount: { prop: 'HeavyMeleeSpiritDamage' }, damageType: 'spirit' });
    // HeavyMeleeSpiritDamage = 75 + 0.9 x SP; SP 100: 75 + 90 = 165
    expect(abilityRow(B, key, 'ground_pound', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(165, 6);
  });

  it('Feed The Birds: full-channel pigeon barrage (A139)', () => {
    const key = 'ability_baba_ultimate_2';
    const a = curatedAbility(B, key);
    expect(kinds(key)).toEqual([['pigeons', 'instant', 0]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'BarrageMaxDamage' }, assumptions: ['A139', 'A157'], channel: { duration: { prop: 'AbilityChannelTime' } } });
    // T0, SP 50: 650 + 1.6 x 50 = 730
    expect(abilityRow(B, key, 'pigeons', { tier: 0, spiritPower: 50 }).perUse).toBeCloseTo(730, 6);
    // T3 adds +125 and a 1.5 spirit scale: SP 100: 650 + 125 + (1.6 + 1.5) x 100 = 1085
    expect(abilityRow(B, key, 'pigeons', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(1085, 6);
  });

  it('Naptime: one wake hit', () => {
    const key = 'ability_familiar_ability01';
    expect(kinds(key)).toEqual([['wake', 'instant', 0]]);
    // AwakeDamage = 120 + 1.6 x SP; SP 50: 120 + 80 = 200
    expect(abilityRow(B, key, 'wake', { tier: 0, spiritPower: 50 }).perUse).toBeCloseTo(200, 6);
  });

  it('Shocking Reanimation: blast behind "Victor has just revived", default off', () => {
    const key = 'ability_frank_revive';
    const a = curatedAbility(B, key);
    const cond = 'ability.ability_frank_revive.just_revived';
    expect(kinds(key)).toEqual([['blast', 'instant', 0]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'Damage' }, condition: cond });
    expect(a.conditions).toEqual([{ kind: 'toggle', id: cond, label: 'Victor has just revived', default: false }]);
    expect(a.modelNotes).toMatch(/BonusDamagePerBullet.*\(AE4, AE5\)/);
    // default off: the blast contributes nothing
    const off = abilityRows(B, key, { tier: 3, spiritPower: 100 });
    expect(off.reduce((s, r) => s + (r.perUse ?? 0), 0)).toBe(0);
    // on, T3, SP 100: Damage = 200 + 175 + 2 x 100 = 575
    const on = abilityRow(B, key, 'blast', { tier: 3, spiritPower: 100, conditions: { [cond]: true } });
    expect(on.perUse).toBeCloseTo(575, 6);
  });

  it('Itani Lo Sahn: impact and delayed hit; +BonusDamagePercent% on the delayed hit at or below the threshold (M51)', () => {
    const key = 'ability_fencer_ultimate';
    const a = curatedAbility(B, key);
    const cond = 'ability.ability_fencer_ultimate.low_health';
    expect(kinds(key)).toEqual([['impact', 'instant', 0], ['delayed', 'instant', 0]]);
    expect(a.damage.map((d) => d.approximate)).toEqual([false, false]);
    expect(a.damage[1]).toMatchObject({
      amount: { prop: 'DelayedDamage' },
      multipliers: [{ pct: { prop: 'BonusDamagePercent' }, condition: cond, minTier: 0 }],
    });
    expect(a.conditions).toEqual([
      { kind: 'context', id: cond, label: 'Target at or below the low-health threshold', source: 'targetHealthPct', op: 'lte', threshold: { prop: 'LowHealthEnemyThresholdPct' } },
    ]);
    expect(a.modelNotes).not.toMatch(/AE7/);
    // SP 100: impact 70 + 0.77 x 100 = 147; delayed 200 + 2.6 x 100 = 460 at the default 100% target health (bonus off)
    expect(abilityRow(B, key, 'impact', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(147, 6);
    expect(abilityRow(B, key, 'delayed', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(460, 6);
    expect(abilityRow(B, key, 'delayed', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(460, 6);
    // target at 51%: still off; at 50% (the threshold, lte) and 40%: on
    const at = (pct: number, tier: 0 | 3) =>
      abilityRow(B, key, 'delayed', { tier, spiritPower: 100, target: { maxHealth: 2500, currentHealthPct: pct } }).perUse;
    expect(at(51, 0)).toBeCloseTo(460, 6);
    // T0: 460 x (1 + 60 / 100) = 736
    expect(at(50, 0)).toBeCloseTo(736, 6);
    expect(at(40, 0)).toBeCloseTo(736, 6);
    // T3: BonusDamagePercent 60 + 60 = 120: 460 x 2.2 = 1012
    expect(at(40, 3)).toBeCloseTo(1012, 6);
    // the impact never takes the bonus
    expect(abilityRow(B, key, 'impact', { tier: 3, spiritPower: 100, target: { maxHealth: 2500, currentHealthPct: 40 } }).perUse)
      .toBeCloseTo(147, 6);
  });

  it('Borrowed Decree: one ghoul explosion; more ghouls and T3 named as not counted', () => {
    const key = 'ability_necro_gravestone';
    const a = curatedAbility(B, key);
    expect(kinds(key)).toEqual([['ghoul_explosion', 'instant', 0]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'Damage' }, hits: { const: 1 }, approximate: true });
    expect(a.modelNotes).toMatch(/further ghouls.*\(R5\)/);
    expect(a.modelNotes).toMatch(/CurrentHealthDamagePercentage.*names its damage type \(gate ruling S11, R5\)/);
    expect(a.damage).toHaveLength(1); // S11: the T3 % of current health stays out
    // Damage = 115 + 1.27 x SP; SP 100: 115 + 127 = 242
    expect(abilityRow(B, key, 'ghoul_explosion', { tier: 0, spiritPower: 100 }).perUse).toBeCloseTo(242, 6);
  });

  it('Leech Therapy: one DPS for AbilityDuration in TickRate ticks, not a zone', () => {
    const key = 'ability_nurse_leech_therapy';
    const a = curatedAbility(B, key);
    expect(kinds(key)).toEqual([['leech', 'dot', 0]]);
    expect(a.damage[0]).toMatchObject({
      dps: { prop: 'DPS' }, duration: { prop: 'AbilityDuration' }, tickInterval: { prop: 'TickRate' }, approximate: true,
    });
    expect((a.damage[0] as { zone?: true }).zone).toBeUndefined();
    // T0, SP 100: DPS = 23 + 0.19 x 100 = 42 per second. A5: floor(5 / 0.38) = 13 ticks of 42 x 0.38 = 15.96,
    // total 13 x 15.96 = 207.48
    const r0 = abilityRow(B, key, 'leech', { tier: 0, spiritPower: 100 });
    expect(r0.perSecond).toBeCloseTo(42, 6);
    expect(r0.perHit.final).toBeCloseTo(15.96, 6);
    expect(r0.perUse).toBeCloseTo(207.48, 6);
    // T3 adds a 0.3 spirit scale: SP 100: 23 + 0.49 x 100 = 72 per second
    expect(abilityRow(B, key, 'leech', { tier: 3, spiritPower: 100 }).perSecond).toBeCloseTo(72, 6);
  });
});

describe('batch 3: Light Eater (gate ruling, amends R5)', () => {
  it('one conservative spirit hit of Damage per cast; FlareDamage, repeats and melee detonation named as not counted', () => {
    const key = 'ability_unicorn_radiantblast';
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('curated');
    expect(kinds(key)).toEqual([['hit', 'instant', 0]]);
    expect(a.damage[0]).toMatchObject({ amount: { prop: 'Damage' }, hits: { const: 1 }, damageType: 'spirit', approximate: true });
    expect(a.modelNotes).toMatch(/Not counted: FlareDamage.*TickRate.*melee detonation/);
    // T0, SP 50: Damage = 15 + 0.34 x 50 = 32
    expect(abilityRow(B, key, 'hit', { tier: 0, spiritPower: 50 }).perUse).toBeCloseTo(32, 6);
    // T3 adds +22 and a 0.2 spirit scale: SP 100: 15 + 22 + (0.34 + 0.2) x 100 = 91
    expect(abilityRow(B, key, 'hit', { tier: 3, spiritPower: 100 }).perUse).toBeCloseTo(91, 6);
  });
});

describe('batch 3: unmodelled abilities (R3, R4, R5)', () => {
  const cases: Array<[string, RegExp]> = [
    ['ability_familiar_attach', /Buff-only \(R4\).*\(AE5\)/],
    ['ability_familiar_helpinghands', /The page does not say what Damage hits/],
    ['ability_frank_painaura', /gives the tick.*no hold time/],
    ['ability_fencer_lunge', /T3 adds 30, 45 and 65.*1\.15.*hold timing/],
    ['ability_necro_fear', /Buff-only \(R4\).*\(AE5/],
    ['mirage_sand_phantom', /what applies a mark/],
  ];
  it.each(cases)('%s is unmodelled with no rows and names the reason', (key, reason) => {
    const a = curatedAbility(B, key);
    expect(a.modelStatus).toBe('unmodelled');
    expect(a.damage).toEqual([]);
    expect(a.modifiers).toEqual([]);
    expect(a.modelNotes).toMatch(reason);
    expect(abilityRows(B, key, { tier: 3, spiritPower: 100 })).toEqual([]);
  });

  it('the batch covers exactly its 15 keys', () => {
    expect(Object.keys(B).sort()).toEqual([
      'ability_baba_bench_run', 'ability_baba_bubbling_brew', 'ability_baba_ultimate_2',
      'ability_familiar_ability01', 'ability_familiar_attach', 'ability_familiar_helpinghands',
      'ability_fencer_lunge', 'ability_fencer_ultimate', 'ability_frank_painaura', 'ability_frank_revive',
      'ability_necro_fear', 'ability_necro_gravestone', 'ability_nurse_leech_therapy',
      'ability_unicorn_radiantblast', 'mirage_sand_phantom',
    ]);
  });
});
