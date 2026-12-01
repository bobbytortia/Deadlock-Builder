import { describe, expect, it } from 'vitest';
import { inferUnit } from '../src/normalise/units.ts';

const u = (key: string, o: { suffix?: string | null; scales?: string[]; cardType?: string | null } = {}) =>
  inferUnit({ key, suffix: o.suffix ?? null, scaleTypes: o.scales ?? [], cardType: o.cardType ?? null });

describe('inferUnit (spec §5.2), one real example per rule', () => {
  it('0. explicit key table wins over every regex rule', () => {
    expect(u('BonusFireRate')).toBe('percent');
    expect(u('TechResist')).toBe('percent');
    expect(u('TechRangeMultiplier')).toBe('percent'); // would otherwise be unknown
    expect(u('BuildUpPerShot')).toBe('percent');
    expect(u('BulletResistReduction', { scales: ['duration'] })).toBe('percent'); // beats scale rule
    expect(u('AbilityUnitTargetLimit')).toBe('count');
    expect(u('MaxStacks')).toBe('count');
    expect(u('Stamina')).toBe('count');
    expect(u('AbilityChargesConditionally')).toBe('count');
    expect(u('BossDamageScale')).toBe('multiplier');
  });
  it('1. string suffix', () => {
    expect(u('ChainRadius', { suffix: 'm' })).toBe('meters'); // Tesla Bullets "8m"
    expect(u('SlowDuration', { suffix: 's' })).toBe('seconds'); // "2s"
    expect(u('Anything', { suffix: '%' })).toBe('percent');
    expect(u('Anything', { suffix: 'm/s' })).toBe('meters_per_second');
  });
  it('1b. judgement: a bare "m" on a *Speed key is a speed', () => {
    expect(u('BonusMoveSpeed', { suffix: 'm' })).toBe('meters_per_second'); // "1.75m"
    expect(u('BonusSprintSpeed', { suffix: 'm' })).toBe('meters_per_second');
  });
  it('2. scale types', () => {
    expect(u('AbilityCooldown', { scales: ['cooldown'] })).toBe('seconds');
    expect(u('SleepDuration', { scales: ['duration'] })).toBe('seconds');
    expect(u('AbilityChargeCooldown', { scales: ['charge_cooldown'] })).toBe('seconds');
    expect(u('AbilityCastRange', { scales: ['range'] })).toBe('meters');
    expect(u('Radius', { scales: ['radius'] })).toBe('meters');
  });
  it('3. percent keys', () => {
    expect(u('SlowPercent')).toBe('percent');
    expect(u('ProcChance')).toBe('percent');
    expect(u('DotHealthPercent', { scales: ['spirit'] })).toBe('percent');
    expect(u('BaseAttackDamagePercentAtMaxDuration')).toBe('percent');
  });
  it('4. per-second keys', () => {
    expect(u('DPS', { scales: ['spirit'] })).toBe('per_second');
    expect(u('HealthDrainedPerSecond')).toBe('per_second');
  });
  it('5. time via card type or key', () => {
    expect(u('X', { cardType: 'cast' })).toBe('seconds');
    expect(u('AbilityCastDelay')).toBe('seconds');
    expect(u('TickRate')).toBe('seconds');
    expect(u('ProcCooldown')).toBe('seconds');
  });
  it('6. distance via card type or key', () => {
    expect(u('X', { cardType: 'distance' })).toBe('meters');
    expect(u('SpottedRadius')).toBe('meters');
    expect(u('BeamLength')).toBe('meters');
  });
  it('7. speed', () => {
    expect(u('ProcBulletSpeed')).toBe('meters_per_second');
  });
  it('8. counts', () => {
    expect(u('MaxStacks')).toBe('count');
    expect(u('ChainCount')).toBe('count');
    expect(u('NumTargets')).toBe('count');
  });
  it('9. flat amounts', () => {
    expect(u('Damage', { cardType: 'tech_damage', scales: ['spirit'] })).toBe('flat');
    expect(u('BonusHealth')).toBe('flat');
    expect(u('TechPower')).toBe('flat');
    expect(u('X', { cardType: 'healing' })).toBe('flat');
  });
  it('10. otherwise unknown', () => {
    expect(u('Spread')).toBe('unknown');
  });
  it('first matching rule wins', () => {
    // scale `duration` beats the Percent key rule
    expect(u('SomethingPercent', { scales: ['duration'] })).toBe('seconds');
    // Percent rule beats the Damage rule
    expect(u('BonusDamagePercent')).toBe('percent');
  });
});

describe('Task 11: Lang-derived per-key units', () => {
  const pct = `CloseRangeBonusWeaponPower LongRangeBonusWeaponPower WeaponPowerPerStack WeaponDamagePerStack AmbushBonusWeaponDamage BonusHeavyMeleeDamage CurrentHealthDamage BulletsBonusMagicDamage MaxHealthDamage CooldownReduction ItemCooldownReduction UltimateCooldownReduction CooldownReductionOnChargedAbilities CooldownBetweenChargeReduction ImbuedCooldownMultiplier FireRateBonus ActiveBonusFireRate ActivatedFireRate FervorFireRate FireRatePerKill ReloadSpeedMultipler MagicIncreasePerStack DeathImmunityDamageReduction HealthStealPctHero EnemyLifeThreshold LifeThreshold LowHealthThreshold`.split(' ');
  for (const k of pct) it(`${k} is percent`, () => expect(u(k, { cardType: 'tech_damage', scales: ['duration'] })).toBe('percent'));
  it('ShootDurationForMax is seconds', () => expect(u('ShootDurationForMax')).toBe('seconds'));
  it('BonusSpiritForChargedAbilities is flat', () => expect(u('BonusSpiritForChargedAbilities')).toBe('flat'));
});
