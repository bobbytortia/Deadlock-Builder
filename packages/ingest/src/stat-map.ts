/** Innate item stat key → StatKey (spec §5.5), plus the explicit ignore list. */
import type { DamageScope, StatKey } from '@dbm/schema';

export interface StatMapping {
  stat: StatKey;
  scope: DamageScope;
  assumptions: string[];
}

const m = (stat: StatKey, scope: DamageScope = 'all', assumptions: string[] = []): StatMapping => ({ stat, scope, assumptions });

export const STAT_MAP: Record<string, StatMapping> = {
  BonusHealth: m('max_health'),
  BonusBaseHealth: m('max_health'),
  BaseAttackDamagePercent: m('weapon_damage_pct', 'weapon'),
  BonusFireRate: m('fire_rate_pct', 'bullet'),
  TechPower: m('spirit_power'),
  SpiritPower: m('spirit_power', 'all', ['A7']),
  SpiritPowerInnate: m('spirit_power', 'all', ['A7']),
  TechPowerPercent: m('spirit_power_pct'),
  TechResist: m('spirit_resist'),
  BulletResist: m('bullet_resist'),
  MeleeResistPercent: m('melee_resist'),
  BonusClipSizePercent: m('clip_size_pct', 'bullet'),
  BonusBulletSpeedPercent: m('bullet_speed_pct', 'bullet'),
  BonusMeleeDamagePercent: m('melee_damage_pct', 'melee'),
  BulletLifestealPercent: m('bullet_lifesteal_pct'),
  AbilityLifestealPercentHero: m('spirit_lifesteal_pct'),
  AbilityLifestealPercentHeroPassive: m('spirit_lifesteal_pct'),
  BonusAbilityDurationPercent: m('ability_duration_pct'),
  // Raw values are percent-like numbers (e.g. 30 for +30%), not 1.3-style multipliers.
  TechRangeMultiplier: m('ability_range_pct'),
  BonusAttackRangePercent: m('falloff_range_pct'),
  BonusAbilityCharges: m('ability_charges'),
  CooldownReduction: m('ability_cooldown_pct'),
  OutgoingDamagePenaltyPercent: m('amp_additive'),
};

export const IGNORED_INNATE = new Set(
  (
    'OutOfCombatHealthRegen BonusSprintSpeed BonusMoveSpeed StaminaCooldownReduction Stamina NonPlayerBonusWeaponPower ' +
    'NonPlayerBulletResist StatusResistancePercent InnateStatusResistancePercent BonusHealthRegen SlideScale ' +
    'MeleeDistanceScale ParryCooldownReduction BonusZoomPercent AirMoveIncreasePercent CooldownBetweenChargeReduction ' +
    'CooldownReductionOnChargedAbilities BonusSpiritForChargedAbilities MaxHealthLossPercent UltimateCooldownReduction ' +
    'GravityScale AirControlPercent HealAmpCastPercent SlowResistancePercent ReduceFootstepSound'
  ).split(' '),
);
