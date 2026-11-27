/**
 * A minimal but realistic dataset: Haze + Sleep Dagger + Tesla Bullets + Opening Rounds,
 * with numbers copied from the wiki Data pages (2026-11-26). Ingest output must look like this.
 */
import type { Dataset } from '../dataset.ts';

const S = (base: number, spirit?: number) => ({
  base,
  scales: spirit === undefined ? [] : [{ type: 'spirit' as const, coef: spirit, multiply: false }],
});
const tier = (t: 1 | 2 | 3, deltas: Record<string, number>) => ({
  tier: t,
  cost: ({ 1: 1, 2: 2, 3: 5 } as const)[t],
  deltas: Object.fromEntries(Object.entries(deltas).map(([k, v]) => [k, { op: 'add' as const, value: v, scales: [] }])),
  description: null,
});
const noAbility = (key: string, slot: 2 | 3 | 4) => ({
  id: null,
  key,
  name: key,
  heroKey: 'hero_haze',
  slot,
  isUltimate: slot === 4,
  image: null,
  description: null,
  props: {},
  upgrades: [tier(1, {}), tier(2, {}), tier(3, {})] as [ReturnType<typeof tier>, ReturnType<typeof tier>, ReturnType<typeof tier>],
  damage: [],
  modifiers: [],
  conditions: [],
  modelStatus: 'no_damage' as const,
  modelNotes: null,
});

export function makeFixture(): Dataset {
  return {
    meta: {
      schemaVersion: 1,
      source: 'https://deadlock.wiki',
      licence: 'CC BY-NC-SA 4.0',
      gameUpdate: '2026-11-24',
      pulledAt: '2026-11-26T00:00:00Z',
      wikiPages: [
        { title: 'Data:HeroData.json', revid: 218833, timestamp: '2026-11-05T14:54:30Z', deadbotBuild: 6851 },
        { title: 'Data:ItemData.json', revid: 245003, timestamp: '2026-11-24T22:53:19Z', deadbotBuild: 6866 },
      ],
      mixedBuilds: true,
      crosscheck: { ran: true, apiClientVersion: 6868, damageMismatches: 0, otherMismatches: 0 },
    },
    heroes: [
      {
        id: 13,
        key: 'hero_haze',
        name: 'Haze',
        releaseDate: '2024-04-24',
        images: { card: '/img/heroes/hero_haze_card.png', icon: '/img/heroes/hero_haze.png' },
        base: {
          maxHealth: 730, lightMelee: 50, heavyMelee: 116, bulletResist: 0, spiritResist: 0,
          critDamageBonusPct: 0, critDamageReceivedPct: 0, baseWeaponDamageIncrease: 0, weaponPowerScale: 1,
          bulletLifestealEffectiveness: 1, spiritLifestealEffectiveness: 1,
        },
        perBoon: {
          bulletDamage: 0.143, bulletDamageAltFire: 0, maxHealth: 33, spiritPower: 0.5, lightMelee: 1.58,
          heavyMelee: 3.6656, bulletResist: 0, spiritResist: 0, attackRange: 0, oracleDps: 1.3619, oracleSustainedDps: 0.71859,
        },
        spiritScaling: {
          bulletDamage: 0, roundsPerSecond: 0, fireRatePct: 0, clipSize: 0.5, bulletResist: 0, spiritResist: 0,
          heavyMelee: 0, maxMoveSpeed: 0, sprintSpeed: 0, baseHealthRegen: 0, oracleDps: 0, oracleSustainedDps: 0.2471,
        },
        weapon: {
          nameKey: 'citadel_weapon_haze_set', bulletDamage: 5.26, roundsPerSecond: 9.5238, clipSize: 25, reloadTime: 2.35,
          reloadSingle: false, reloadDelay: 0, bulletsPerShot: 1, bulletsPerBurst: 1, burstInterShotInterval: 0, ammoPerShot: 1,
          hitOnceAcrossAllBullets: false, canCrit: true, bulletSpeed: 762, spin: null,
          falloff: { startRange: 19.99, endRange: 46, startScale: 1, endScale: 0.1, bias: 0.5 },
          weaponTypes: ['Attribute_EWeaponAttribute_RapidFire'],
          oracle: { dps: 50.095, sustainedDps: 26.432 },
        },
        altFire: null,
        abilityKeys: ['ability_sleep_dagger', 'ability_smoke_bomb', 'ability_stacking_damage', 'ability_bullet_flurry'],
        forms: [],
      },
    ],
    abilities: [
      {
        id: null,
        key: 'ability_sleep_dagger',
        name: 'Sleep Dagger',
        heroKey: 'hero_haze',
        slot: 1,
        isUltimate: false,
        image: '/img/abilities/ability_sleep_dagger.png',
        description: null,
        props: {
          Damage: { key: 'Damage', value: S(65, 2.2), unit: 'flat', label: 'Damage', cardType: 'tech_damage', conditional: false },
          AbilityCooldown: { key: 'AbilityCooldown', value: { base: 30, scales: [{ type: 'cooldown', coef: 1, multiply: false }] }, unit: 'seconds', label: 'Cooldown', cardType: 'cooldown', conditional: false },
        },
        upgrades: [tier(1, { BulletResistReduction: -10 }), tier(2, { SleepDuration: 1 }), tier(3, { AbilityCooldown: -17 })],
        damage: [
          {
            kind: 'instant', id: 'hit', label: 'Dagger hit', damageType: 'spirit', amount: { prop: 'Damage' }, hits: { const: 1 },
            condition: null, minTier: 0, citation: 'spirit_power', assumptions: [], approximate: false,
            falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
          },
        ],
        modifiers: [
          {
            id: 'bullet_shred', stat: 'bullet_resist_shred', target: 'enemy', value: { prop: 'BulletResistReduction' }, scope: 'weapon',
            condition: 'ability.ability_sleep_dagger.target_hit', minTier: 1, citation: 'damage_resistance', assumptions: [], approximate: false,
          },
        ],
        conditions: [{ kind: 'toggle', id: 'ability.ability_sleep_dagger.target_hit', label: 'Target hit by Sleep Dagger', default: false }],
        modelStatus: 'curated',
        modelNotes: null,
      },
      noAbility('ability_smoke_bomb', 2),
      noAbility('ability_stacking_damage', 3),
      noAbility('ability_bullet_flurry', 4),
    ],
    items: [
      {
        id: 811521119, key: 'upgrade_chain_lightning', name: 'Tesla Bullets', slot: 'weapon', tier: 3, cost: 3200, activation: 'passive',
        components: [], isImbue: false, image: '/img/items/upgrade_chain_lightning.png', description: null,
        sections: [{ type: 'passive', description: null, cooldown: null, propKeys: ['DamagePerChain', 'ProcChance'] }],
        props: {
          DamagePerChain: { key: 'DamagePerChain', value: S(33, 0.19), unit: 'flat', label: 'Shock Damage', cardType: 'tech_damage', conditional: false },
          ProcChance: { key: 'ProcChance', value: S(15), unit: 'percent', label: 'Proc Chance', cardType: null, conditional: false },
          ProcCooldown: { key: 'ProcCooldown', value: S(0.2), unit: 'seconds', label: null, cardType: null, conditional: false },
          ChainCount: { key: 'ChainCount', value: S(4), unit: 'count', label: null, cardType: null, conditional: false },
        },
        modifiers: [],
        damage: [
          {
            kind: 'on_hit_proc', id: 'shock', label: 'Shock', damageType: 'spirit', trigger: 'bullet', amount: { prop: 'DamagePerChain' },
            procChancePct: { prop: 'ProcChance' }, cooldown: { prop: 'ProcCooldown' }, extraTargets: { prop: 'ChainCount' },
            condition: null, minTier: 0, citation: 'spirit_power', assumptions: [], approximate: false,
            falloff: true, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
          },
        ],
        conditions: [],
        modelStatus: 'curated',
        modelNotes: null,
      },
      {
        id: 1000000001, key: 'upgrade_pristine_emblem', name: 'Opening Rounds', slot: 'weapon', tier: 2, cost: 1600, activation: 'passive',
        components: ['upgrade_high_velocity_mag'], isImbue: false, image: null, description: null, sections: [],
        props: {
          BaseAttackDamagePercent: { key: 'BaseAttackDamagePercent', value: S(8), unit: 'percent', label: 'Weapon Damage', cardType: 'bullet_damage', conditional: false },
          BaseAttackDamagePercentBonus: { key: 'BaseAttackDamagePercentBonus', value: S(25), unit: 'percent', label: 'Weapon Damage', cardType: 'bullet_damage', conditional: true },
        },
        modifiers: [
          { id: 'innate_wd', stat: 'weapon_damage_pct', target: 'self', value: { prop: 'BaseAttackDamagePercent' }, scope: 'weapon', condition: null, minTier: 0, citation: 'weapon_damage', assumptions: [], approximate: false },
          { id: 'high_hp_wd', stat: 'weapon_damage_pct', target: 'self', value: { prop: 'BaseAttackDamagePercentBonus' }, scope: 'weapon', condition: 'item.upgrade_pristine_emblem.target_above_threshold', minTier: 0, citation: 'weapon_damage', assumptions: [], approximate: false },
        ],
        damage: [],
        conditions: [{ kind: 'toggle', id: 'item.upgrade_pristine_emblem.target_above_threshold', label: 'Target above 50% health', default: true }],
        modelStatus: 'curated',
        modelNotes: null,
      },
      {
        id: 1000000002, key: 'upgrade_high_velocity_mag', name: 'High-Velocity Rounds', slot: 'weapon', tier: 1, cost: 800, activation: 'passive',
        components: [], isImbue: false, image: null, description: null, sections: [], props: {}, modifiers: [], damage: [], conditions: [],
        modelStatus: 'no_damage', modelNotes: null,
      },
    ],
    levels: [
      { level: 0, souls: 0, boons: 0, abilityUnlocks: 1, abilityPoints: 0 },
      { level: 1, souls: 200, boons: 1, abilityUnlocks: 1, abilityPoints: 1 },
    ],
    investment: {
      weapon: [{ threshold: 800, bonus: 9 }, { threshold: 4800, bonus: 46 }],
      spirit: [{ threshold: 800, bonus: 7 }],
      vitality: [{ threshold: 800, bonus: 9 }],
    },
    globalConditions: [{ kind: 'toggle', id: 'global.target_parried', label: 'Target parried (+25% damage)', default: false }],
  };
}
