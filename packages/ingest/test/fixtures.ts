/** Small raw fixtures trimmed from real responses (HeroData.hero_haze, ItemData.upgrade_chain_lightning, ...). */
export const weaponRaw = (over: Record<string, unknown> = {}) => ({
  BulletSpeed: 762, BulletDamage: 5.26, RoundsPerSecond: 9.5238, ClipSize: 25, ReloadTime: 2.35, ReloadMovespeed: 1,
  ReloadDelay: 0, ReloadSingle: false, FalloffStartRange: 19.99, FalloffEndRange: 46, FalloffStartScale: 1,
  FalloffEndScale: 0.1, FalloffBias: 0.5, BulletsPerShot: 1, BulletsPerBurst: 1, BurstInterShotInterval: 0,
  HitOnceAcrossAllBullets: false, CanCrit: true, AmmoConsumedPerShot: 1, DPS: 50.095, SustainedDPS: 26.432,
  NameKey: 'citadel_weapon_haze_set', WeaponTypes: ['Attribute_EWeaponAttribute_RapidFire'], ...over,
});

export const heroRaw = (id: number, name: string, over: Record<string, unknown> = {}) => ({
  Name: name, Id: id, InDevelopment: false, MaxHealth: 730, LightMeleeDamage: 50, HeavyMeleeDamage: 116,
  CritDamageBonusPercent: 0, CritDamageReceivedPercent: 0, BaseWeaponDamageIncrease: 0, WeaponPowerScale: 1,
  HeroBulletLifestealEffectiveness: 1, HeroSpiritLifestealEffectiveness: 1,
  LevelScaling: { BulletDamage: 0.143, MaxHealth: 33, PowerIncreases: 1, TechPower: 0.5, LightMeleeDamage: 1.58, HeavyMeleeDamage: 3.6656, DPS: 1.3619, SustainedDPS: 0.71859 },
  SpiritScaling: { ClipSize: 0.5, SustainedDPS: 0.2471 },
  BoundAbilities: {
    '1': { Name: 'A', Key: `ability_${name.toLowerCase()}_1` }, '2': { Name: 'B', Key: `ability_${name.toLowerCase()}_2` },
    '3': { Name: 'C', Key: `ability_${name.toLowerCase()}_3` }, '4': { Name: 'D', Key: `ability_${name.toLowerCase()}_4` },
  },
  Weapon: weaponRaw(), ...over,
});

export const releases = (...entries: Array<{ id: number; hero: string; date?: string }>) => ({ _doc: ['x'], heroes: entries });

export const itemRaw = (name: string | null, over: Record<string, unknown> = {}) => ({
  Name: name, Description: 'Desc <span class="highlight">x</span>', Cost: 800, Tier: 1, Activation: 'Passive', Slot: 'Weapon',
  Components: null, TargetTypes: null, ShopFilters: null, Id: 1000 + Math.floor(Math.random() * 1e6), IsDisabled: false,
  StreetBrawl: false, IsImbue: false, ...over,
});

export const itemCard = (sections: Record<string, unknown> = {}) => ({
  Info1: { Type: 'Innate', DescKey: null, Cooldown: null, ChargeUp: null, Main: [], Alt: [] },
  Upgrades: {}, Other: {}, ...sections,
});
