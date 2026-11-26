/** Heroes (spec §5.1). */
import type { Hero, HeroBase, HeroForm, HeroSpiritScaling, PerBoon, Weapon } from '@dbm/schema';
import { fail, type ReportSink } from '../errors.ts';
import {
  AltFireRaw,
  HeroDataPage,
  HeroFormRaw,
  HeroRaw,
  HeroReleasesPage,
  parseRaw,
  type WeaponRaw,
} from '../raw/index.ts';

const PER_BOON_MAP: Record<string, keyof PerBoon | null> = {
  BulletDamage: 'bulletDamage',
  BulletDamageAltFire: 'bulletDamageAltFire',
  MaxHealth: 'maxHealth',
  TechPower: 'spiritPower',
  LightMeleeDamage: 'lightMelee',
  HeavyMeleeDamage: 'heavyMelee',
  BulletResist: 'bulletResist',
  TechResist: 'spiritResist',
  BonusAttackRange: 'attackRange',
  DPS: 'oracleDps',
  SustainedDPS: 'oracleSustainedDps',
  PowerIncreases: null, // ignored
};

const SPIRIT_SCALING_MAP: Record<string, keyof HeroSpiritScaling> = {
  BulletDamage: 'bulletDamage',
  RoundsPerSecond: 'roundsPerSecond',
  FireRate: 'fireRatePct',
  ClipSize: 'clipSize',
  BulletResist: 'bulletResist',
  TechResist: 'spiritResist',
  HeavyMeleeDamage: 'heavyMelee',
  MaxMoveSpeed: 'maxMoveSpeed',
  SprintSpeed: 'sprintSpeed',
  BaseHealthRegen: 'baseHealthRegen',
  DPS: 'oracleDps',
  SustainedDPS: 'oracleSustainedDps',
};

export function buildPerBoon(owner: string, raw: Record<string, number>): PerBoon {
  const out: PerBoon = {
    bulletDamage: 0, bulletDamageAltFire: 0, maxHealth: 0, spiritPower: 0, lightMelee: 0, heavyMelee: 0,
    bulletResist: 0, spiritResist: 0, attackRange: 0, oracleDps: 0, oracleSustainedDps: 0,
  };
  for (const [k, v] of Object.entries(raw)) {
    if (!(k in PER_BOON_MAP)) fail(`${owner}: unknown LevelScaling key "${k}" (new mechanic after a patch?)`);
    const f = PER_BOON_MAP[k];
    if (f) out[f] = v;
  }
  return out;
}

export function buildSpiritScaling(owner: string, raw: Record<string, number>): HeroSpiritScaling {
  const out: HeroSpiritScaling = {
    bulletDamage: 0, roundsPerSecond: 0, fireRatePct: 0, clipSize: 0, bulletResist: 0, spiritResist: 0,
    heavyMelee: 0, maxMoveSpeed: 0, sprintSpeed: 0, baseHealthRegen: 0, oracleDps: 0, oracleSustainedDps: 0,
  };
  for (const [k, v] of Object.entries(raw)) {
    const f = SPIRIT_SCALING_MAP[k];
    if (!f) fail(`${owner}: unknown SpiritScaling key "${k}" (new mechanic after a patch?)`);
    else out[f] = v;
  }
  return out;
}

const WEAPON_FIELDS = [
  'BulletDamage', 'RoundsPerSecond', 'ClipSize', 'ReloadTime', 'ReloadSingle', 'ReloadDelay', 'BulletsPerShot',
  'BulletsPerBurst', 'BurstInterShotInterval', 'AmmoConsumedPerShot', 'HitOnceAcrossAllBullets', 'CanCrit',
  'BulletSpeed', 'FalloffStartRange', 'FalloffEndRange', 'FalloffStartScale', 'FalloffEndScale', 'FalloffBias',
  'NameKey', 'WeaponTypes', 'DPS', 'SustainedDPS',
] as const;

export function buildWeapon(raw: WeaponRaw): Weapon {
  return {
    nameKey: raw.NameKey ?? '',
    bulletDamage: raw.BulletDamage,
    roundsPerSecond: raw.RoundsPerSecond,
    clipSize: raw.ClipSize,
    reloadTime: raw.ReloadTime,
    reloadSingle: raw.ReloadSingle,
    reloadDelay: raw.ReloadDelay,
    bulletsPerShot: raw.BulletsPerShot ? raw.BulletsPerShot : 1,
    bulletsPerBurst: raw.BulletsPerBurst ? raw.BulletsPerBurst : 1,
    burstInterShotInterval: raw.BurstInterShotInterval,
    ammoPerShot: raw.AmmoConsumedPerShot,
    hitOnceAcrossAllBullets: raw.HitOnceAcrossAllBullets,
    canCrit: raw.CanCrit,
    bulletSpeed: raw.BulletSpeed,
    spin:
      raw.RoundsPerSecondAtMaxSpin !== undefined
        ? {
            roundsPerSecondAtMaxSpin: raw.RoundsPerSecondAtMaxSpin,
            acceleration: raw.SpinAcceleration ?? 0,
            deceleration: raw.SpinDeceleration ?? 0,
          }
        : null,
    falloff: {
      startRange: raw.FalloffStartRange,
      endRange: raw.FalloffEndRange,
      startScale: raw.FalloffStartScale,
      endScale: raw.FalloffEndScale,
      bias: raw.FalloffBias,
    },
    weaponTypes: raw.WeaponTypes ?? [],
    oracle: { dps: raw.DPS, sustainedDps: raw.SustainedDPS },
  };
}

interface BaseFields {
  MaxHealth: number; LightMeleeDamage: number; HeavyMeleeDamage: number; BulletResist?: number | undefined;
  TechResist?: number | undefined; CritDamageBonusPercent: number; CritDamageReceivedPercent: number;
  BaseWeaponDamageIncrease: number; WeaponPowerScale: number; HeroBulletLifestealEffectiveness: number;
  HeroSpiritLifestealEffectiveness: number;
}

function buildBase(raw: BaseFields): HeroBase {
  return {
    maxHealth: raw.MaxHealth,
    lightMelee: raw.LightMeleeDamage,
    heavyMelee: raw.HeavyMeleeDamage,
    bulletResist: raw.BulletResist ?? 0,
    spiritResist: raw.TechResist ?? 0,
    critDamageBonusPct: raw.CritDamageBonusPercent,
    critDamageReceivedPct: raw.CritDamageReceivedPercent,
    baseWeaponDamageIncrease: raw.BaseWeaponDamageIncrease,
    weaponPowerScale: raw.WeaponPowerScale,
    bulletLifestealEffectiveness: raw.HeroBulletLifestealEffectiveness,
    spiritLifestealEffectiveness: raw.HeroSpiritLifestealEffectiveness,
  };
}

function buildAltFire(hero: string, primary: WeaponRaw, altRaw: unknown, report: ReportSink): Weapon {
  const alt = parseRaw(`${hero}.Weapon.AltFire`, AltFireRaw, altRaw) as Record<string, unknown>;
  // Spin belongs to the weapon mode itself: the alt fire never inherits the primary's spin.
  const merged: Record<string, unknown> = { ...primary, RoundsPerSecondAtMaxSpin: undefined, SpinAcceleration: undefined, SpinDeceleration: undefined };
  for (const f of ['RoundsPerSecondAtMaxSpin', 'SpinAcceleration', 'SpinDeceleration']) if (alt[f] !== undefined) merged[f] = alt[f];
  for (const f of WEAPON_FIELDS) {
    if (alt[f] === undefined || alt[f] === null) {
      if (f !== 'BulletsPerShot' && f !== 'BulletsPerBurst') report.altFireFallbacks.push({ hero, field: f });
    } else merged[f] = alt[f];
  }
  return buildWeapon(merged as WeaponRaw);
}

export interface HeroesResult {
  heroes: Hero[];
}

export function normaliseHeroes(heroDataRaw: unknown, releasesRaw: unknown, report: ReportSink): HeroesResult {
  const data = parseRaw('Data:HeroData.json', HeroDataPage, heroDataRaw);
  const releases = parseRaw('Data:HeroReleases.json', HeroReleasesPage, releasesRaw);

  const transformed = Object.keys(data).filter((k) => k.endsWith('_transformed'));
  const unexpected = transformed.filter((k) => k !== 'hero_werewolf_transformed');
  if (unexpected.length) fail(`HeroData has unexpected form key(s): ${unexpected.join(', ')}. Architect must decide how to model them.`);

  const idToKey = new Map<number, string>();
  for (const [k, v] of Object.entries(data)) {
    if (typeof v.Id === 'number') idToKey.set(v.Id, k);
  }

  const heroes: Hero[] = [];
  for (const rel of releases.heroes) {
    if (!rel.date) continue;
    const key = idToKey.get(rel.id);
    if (!key) {
      fail(`Hero "${rel.hero}" (id ${rel.id}) has a release date but is missing from HeroData`);
      continue;
    }
    // NB: InDevelopment is deliberately ignored (stale flag; user decision 2026-11-26).
    const raw = parseRaw(`Data:HeroData.json ${key}`, HeroRaw, data[key]);
    const abilityKeys = ['1', '2', '3', '4'].map((s) => {
      const a = raw.BoundAbilities[s];
      return a ? a.Key : fail(`${key}: BoundAbilities slot ${s} is missing`);
    }) as [string, string, string, string];

    if (!raw.Weapon.NameKey) fail(`${key}: Weapon.NameKey is missing`);
    const forms: HeroForm[] = [];
    if (key === 'hero_werewolf') {
      const formRaw = data.hero_werewolf_transformed;
      if (!formRaw) fail('hero_werewolf has no hero_werewolf_transformed entry in HeroData');
      else {
        const f = parseRaw('Data:HeroData.json hero_werewolf_transformed', HeroFormRaw, formRaw);
        const formKeys = ['1', '2', '3', '4'].map((s) => f.BoundAbilities[s]?.Key ?? '(none)');
        if (formKeys.join() !== abilityKeys.join())
          report.formDifferences.push(
            `hero_werewolf_transformed BoundAbilities differ from hero_werewolf: ${formKeys.join(', ')} vs ${abilityKeys.join(', ')} (forms add no abilities)`,
          );
        forms.push({
          key: 'hero_werewolf_transformed',
          name: f.Name,
          activatedByAbility: abilityKeys[3],
          base: buildBase(f),
          perBoon: buildPerBoon('hero_werewolf_transformed', f.LevelScaling),
          weapon: buildWeapon(f.Weapon),
        });
        if (!f.Weapon.NameKey)
          report.formDifferences.push('hero_werewolf_transformed Weapon has no NameKey: nameKey set to "" (not invented)');
      }
    }

    if (raw.BulletResist !== undefined || raw.TechResist !== undefined)
      report.heroStartingResists.push({ hero: key, bulletResist: raw.BulletResist ?? 0, spiritResist: raw.TechResist ?? 0 });

    heroes.push({
      id: rel.id,
      key,
      name: raw.Name,
      releaseDate: rel.date,
      images: { card: `/img/heroes/${key}_card.png`, icon: `/img/heroes/${key}.png` },
      base: buildBase(raw),
      perBoon: buildPerBoon(key, raw.LevelScaling),
      spiritScaling: buildSpiritScaling(key, raw.SpiritScaling),
      weapon: buildWeapon(raw.Weapon),
      altFire: raw.Weapon.AltFire ? buildAltFire(key, raw.Weapon, raw.Weapon.AltFire, report) : null,
      abilityKeys,
      forms,
    });
  }
  heroes.sort((a, b) => a.name.localeCompare(b.name));
  return { heroes };
}
