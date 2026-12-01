/** Deterministic unit inference (spec §5.2). The first matching rule wins. */
import type { Unit } from '@dbm/schema';

export interface UnitInput {
  key: string;
  /** Unit suffix of a raw string value such as `"8m"`, `"0.5s"`, `"25%"`; null for numbers. */
  suffix: string | null;
  scaleTypes: string[];
  cardType: string | null;
}

/** Rule 0: explicit key → unit table, checked before everything else. */
export const UNIT_BY_KEY: Record<string, Unit> = {
  ...Object.fromEntries(
    ('BonusFireRate FireRateSlow TechResist BulletResist MeleeResist BulletResistReduction TechResistReduction ' +
      'SpiritResistReduction TechArmorDamageReduction BulletArmorDamageReduction BulletArmorReduction ' +
      'MagicResistReduction BuildUpPerShot TechRangeMultiplier StatusResistancePercent')
      .split(' ')
      .map((k) => [k, 'percent' as Unit]),
  ),
  ...Object.fromEntries(
    'AbilityUnitTargetLimit MaxStacks Stamina AbilityChargesConditionally AbilityCharges'.split(' ').map((k) => [k, 'count' as Unit]),
  ),
  // Damage-relevant keys whose Lang entry carries a '%' postfix (Data:Lang en.json, docs/item-effects.md "Data observations").
  // Lang keys: Citadel_<prop> / <prop>_postfix = "%". The inference used to give flat, seconds or unknown.
  CloseRangeBonusWeaponPower: 'percent',
  LongRangeBonusWeaponPower: 'percent',
  WeaponPowerPerStack: 'percent',
  WeaponDamagePerStack: 'percent',
  AmbushBonusWeaponDamage: 'percent',
  BonusHeavyMeleeDamage: 'percent',
  CurrentHealthDamage: 'percent',
  BulletsBonusMagicDamage: 'percent',
  MaxHealthDamage: 'percent',
  CooldownReduction: 'percent',
  ItemCooldownReduction: 'percent',
  UltimateCooldownReduction: 'percent',
  CooldownReductionOnChargedAbilities: 'percent',
  CooldownBetweenChargeReduction: 'percent',
  ImbuedCooldownMultiplier: 'percent',
  FireRateBonus: 'percent',
  ActiveBonusFireRate: 'percent',
  ActivatedFireRate: 'percent',
  FervorFireRate: 'percent',
  FireRatePerKill: 'percent',
  ReloadSpeedMultipler: 'percent',
  MagicIncreasePerStack: 'percent',
  DeathImmunityDamageReduction: 'percent',
  HealthStealPctHero: 'percent',
  EnemyLifeThreshold: 'percent',
  LifeThreshold: 'percent',
  LowHealthThreshold: 'percent',
  // Lang: ShootDurationForMax postfix "s" (seconds to reach the maximum bonus).
  ShootDurationForMax: 'seconds',
  // Lang: no postfix; flat spirit power for charged abilities (was unknown).
  BonusSpiritForChargedAbilities: 'flat',
  BossDamageScale: 'multiplier',
  // Angles that a card type would otherwise label as metres. Degrees have no Unit; stay unknown.
  LockonConeAngle: 'unknown',
  TargetingConeAngle: 'unknown',
};

const SPEED_KEY = /(Speed|MoveSpeed|Movespeed)$/i;

export function inferUnit(i: UnitInput): Unit {
  const { key, suffix, scaleTypes, cardType } = i;
  // 0. Explicit table.
  const fixed = UNIT_BY_KEY[key];
  if (fixed) return fixed;
  // 1. String suffix.
  if (suffix !== null) {
    if (suffix === 'm/s') return 'meters_per_second';
    // JUDGEMENT (deviation from the letter of §5.2): the wiki writes move speeds as "1.75m" (metres per second
    // without the "/s"). A bare `m` on a *Speed key is a speed, not a distance.
    if (suffix === 'm') return SPEED_KEY.test(key) ? 'meters_per_second' : 'meters';
    if (suffix === 's') return 'seconds';
    if (suffix === '%') return 'percent';
  }
  // 2. Scale types.
  if (scaleTypes.some((t) => t === 'duration' || t === 'cooldown' || t === 'charge_cooldown')) return 'seconds';
  if (scaleTypes.some((t) => t === 'range' || t === 'radius')) return 'meters';
  // 3. Percent keys.
  if (/(Percent|Pct|Percentage|Chance)$/.test(key) || key.includes('Percent')) return 'percent';
  // 4. Per-second keys.
  if (/(DPS|PerSecond|PerSec)$/.test(key)) return 'per_second';
  // 5. Time.
  if (
    (cardType !== null && ['duration', 'cooldown', 'charge_cooldown', 'cast', 'time'].includes(cardType)) ||
    /(Duration|Cooldown|Delay|Time|Interval|TickRate|Lifetime)$/.test(key)
  )
    return 'seconds';
  // 6. Distance.
  if (
    (cardType !== null && ['distance', 'range', 'radius'].includes(cardType)) ||
    /(Range|Radius|Distance|Height|Width|Length)$/.test(key)
  )
    return 'meters';
  // 7. Speed.
  if (/Speed$/.test(key)) return 'meters_per_second';
  // 8. Counts.
  if (/(Stacks|Charges|Count|Bullets|Targets|Shots|Pulses|Chains)$/.test(key)) return 'count';
  // 9. Flat amounts.
  if (
    (cardType !== null &&
      ['tech_damage', 'bullet_damage', 'melee_damage', 'health', 'healing', 'combat_barrier'].includes(cardType)) ||
    /(Damage|Health|Barrier|Heal|Amount|Power)$/.test(key)
  )
    return 'flat';
  // 10. Unknown.
  return 'unknown';
}
