/**
 * M43 (A135): fight damage by delivery class. Hand-computed cases on the Haze fixture
 * (5.26 per bullet, 9.5238 rounds/s, clip 25, reload 2.35 s, no falloff at 0 m, no resist).
 * In a 10 s fight the weapon fires 5.3 s (M38): mag 1 0..2.625, reload to 4.975, mag 2 to 7.600, reload to 9.950, mag 3 0.05 s.
 */
import { describe, expect, it } from 'vitest';
import type { ConditionDef, Dataset, DamageProfile, Item, Modifier } from '@dbm/schema';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { computeBuild, deliveryOf, deliveryWeight, fightDamage, measure } from '../src/index.ts';
import { build, hasDataset, loadDataset } from './helpers.ts';

const locked = ['locked', 'locked', 'locked', 'locked'] as const;
const HPS = 9.5238;
const HAZE_DPS = 5.26 * HPS;
const P = (key: string, base: number) => ({
  key, unit: 'flat' as const, label: null, cardType: null, conditional: false, value: { base, scales: [] },
});
const common = {
  condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
  falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
};
function addItem(ds: Dataset, key: string, o: Partial<Item>): Dataset {
  ds.items.push({
    id: 2000000000 + ds.items.length, key, name: key, slot: 'spirit', tier: 1, cost: 500, activation: 'passive', components: [],
    isImbue: false, image: null, description: null, sections: [], props: {}, modifiers: [], damage: [], conditions: [],
    modelStatus: 'curated', modelNotes: null, ...o,
  } as Item);
  return ds;
}
/** Sleep Dagger as one 65 spirit hit, cooldown 4: casts at 0, 4, 8 in a 10 s fight -> 195. */
function dagger(ds: Dataset = makeFixture()): Dataset {
  const a = ds.abilities[0]!;
  a.props = { AbilityCooldown: P('AbilityCooldown', 4) };
  a.damage = [{ ...common, kind: 'instant', id: 'hit', label: 'Hit', damageType: 'spirit', amount: { const: 65 }, hits: { const: 1 } }];
  a.modifiers = [];
  a.conditions = [];
  return ds;
}
const approx = (a: number, b: number, digits = 6) => expect(a).toBeCloseTo(b, digits);

describe('deliveryOf (M43): by delivery, not by damage type', () => {
  const proc = (trigger: 'bullet' | 'headshot' | 'melee' | 'ability_damage'): DamageProfile =>
    ({ ...common, kind: 'on_hit_proc', id: 'p', label: 'p', damageType: 'spirit', trigger, amount: { const: 1 }, procChancePct: null, cooldown: null, extraTargets: null }) as DamageProfile;
  it('weapon and bullet-triggered rows are gun, whatever their damage type', () => {
    expect(deliveryOf('weapon', null)).toBe('gun');
    expect(deliveryOf('item', proc('bullet'))).toBe('gun');
    expect(deliveryOf('item', proc('headshot'))).toBe('gun');
    expect(deliveryOf('item', { ...common, kind: 'build_up', id: 'b', label: 'b', damageType: 'spirit', trigger: 'bullet', onTrigger: 'x', buildUpPerShot: { const: 10 } } as unknown as DamageProfile)).toBe('gun');
  });
  it('abilities, item actives, ability-triggered procs and extra casts are spirit', () => {
    expect(deliveryOf('ability', null)).toBe('spirit');
    expect(deliveryOf('item', proc('ability_damage'))).toBe('spirit');
    expect(deliveryOf('item', { ...common, kind: 'instant', id: 'i', label: 'i', damageType: 'bullet', amount: { const: 1 }, hits: { const: 1 } })).toBe('spirit');
    expect(deliveryOf('item', null)).toBe('spirit'); // extra cast (M31)
  });
  it('rows the fight excludes are in neither class', () => {
    expect(deliveryOf('melee_light', null)).toBeNull();
    expect(deliveryOf('melee_heavy', null)).toBeNull();
    expect(deliveryOf('alt_fire', null)).toBeNull();
    expect(deliveryOf('item', proc('melee'))).toBeNull();
  });
  it('weights: any counts both, gun and spirit only their own', () => {
    for (const d of ['gun', 'spirit'] as const) {
      expect(deliveryWeight(undefined, d)).toBe(1);
      expect(deliveryWeight('any', d)).toBe(1);
    }
    expect(deliveryWeight('gun', 'gun')).toBe(1);
    expect(deliveryWeight('gun', 'spirit')).toBe(0);
    expect(deliveryWeight('spirit', 'spirit')).toBe(1);
    expect(deliveryWeight('spirit', 'gun')).toBe(0);
  });
});

describe('fightDamage class totals (M43)', () => {
  it('W-B1 weapon only: gun = total = 5.26 × 9.5238 × 5.3, spirit = abilities = 0', () => {
    const r = fightDamage(makeFixture(), build('hero_haze', { abilities: [...locked] }), 10);
    approx(r.gun, HAZE_DPS * 5.3);
    expect(r.gun).toBe(r.total);
    expect(r.spirit).toBe(0);
    expect(r.abilities).toBe(0);
  });
  it('W-B2 an ability row is spirit and abilities: 3 casts × 65 = 195', () => {
    const r = fightDamage(dagger(), build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] }), 10);
    approx(r.spirit, 195, 9);
    approx(r.abilities, 195, 9);
    approx(r.gun, HAZE_DPS * 5.3);
    approx(r.gun + r.spirit, r.total, 9);
  });
  it('W-B3 a bullet proc dealing spirit damage is gun: 1 per bullet × 9.5238 × 5.3 = 50.476', () => {
    const ds = addItem(makeFixture(), 'upgrade_zap', {
      slot: 'weapon',
      damage: [{ ...common, kind: 'on_hit_proc', id: 'zap', label: 'Zap', damageType: 'spirit', trigger: 'bullet', amount: { const: 1 }, procChancePct: null, cooldown: null, extraTargets: null } as DamageProfile],
    });
    const r = fightDamage(ds, build('hero_haze', { abilities: [...locked], items: ['upgrade_zap'] }), 10);
    approx(r.bySource['upgrade_zap.zap']!, HPS * 5.3);
    approx(r.gun, HAZE_DPS * 5.3 + HPS * 5.3);
    expect(r.spirit).toBe(0);
  });
  it('W-B4 Tesla Bullets (fixture): its shock row is gun', () => {
    const r = fightDamage(makeFixture(), build('hero_haze', { abilities: [...locked], items: ['upgrade_chain_lightning'] }), 10);
    const shock = r.bySource['upgrade_chain_lightning.shock']!;
    expect(shock).toBeGreaterThan(0);
    approx(r.gun, r.bySource.weapon! + shock, 9);
    expect(r.spirit).toBe(0);
  });
  it('W-B5 an ability-triggered proc and its nested row are spirit, not abilities: 3 × 10 + 3 × 5 = 45', () => {
    const ds = addItem(dagger(), 'upgrade_burst', {
      damage: [
        { ...common, kind: 'on_hit_proc', id: 'burst', label: 'Burst', damageType: 'spirit', trigger: 'ability_damage', amount: { const: 10 }, procChancePct: null, cooldown: null, extraTargets: null, onTrigger: ['after'] } as DamageProfile,
        { ...common, kind: 'instant', id: 'after', label: 'After', damageType: 'bullet', amount: { const: 5 }, hits: { const: 1 } },
      ],
    });
    const r = fightDamage(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'], items: ['upgrade_burst'] }), 10);
    approx(r.bySource['upgrade_burst.burst']!, 30, 9);
    approx(r.bySource['upgrade_burst.after']!, 15, 9);
    approx(r.spirit, 195 + 45, 9);
    approx(r.abilities, 195, 9);
    approx(r.gun, HAZE_DPS * 5.3);
  });
  it('W-B6 an item active is spirit, not abilities: cooldown 6 -> casts at 0 and 6, 2 × 100 = 200', () => {
    const ds = addItem(makeFixture(), 'upgrade_active', {
      activation: 'active',
      props: { AbilityCooldown: P('AbilityCooldown', 6) },
      damage: [{ ...common, kind: 'instant', id: 'boom', label: 'Boom', damageType: 'spirit', amount: { const: 100 }, hits: { const: 1 } }],
    });
    const r = fightDamage(ds, build('hero_haze', { abilities: [...locked], items: ['upgrade_active'] }), 10);
    approx(r.spirit, 200, 9);
    expect(r.abilities).toBe(0);
    approx(r.gun, HAZE_DPS * 5.3);
  });
  it('W-B7 zone toggle on (M42 blending): gun = 5.6 s-equivalent of weapon and proc, spirit = the area 20; they sum to the total', () => {
    const ZONE = 'item.upgrade_zone.in_area';
    const toggle: ConditionDef = { kind: 'toggle', id: ZONE, label: 'Target stands in the area', default: true, zone: true };
    const shred: Modifier = { id: 'shred', stat: 'bullet_resist_shred', target: 'enemy', value: { const: 20 }, scope: 'weapon', condition: ZONE, minTier: 0, citation: null, assumptions: [], approximate: false };
    const ds = addItem(makeFixture(), 'upgrade_zone', {
      activation: 'active',
      props: { AbilityCooldown: P('AbilityCooldown', 30) },
      conditions: [toggle],
      modifiers: [shred],
      damage: [
        { ...common, kind: 'dot', id: 'area', label: 'Area', damageType: 'spirit', dps: { const: 10 }, duration: { const: 5 }, tickInterval: { const: 0.5 }, zone: true },
        { ...common, kind: 'on_hit_proc', id: 'zap', label: 'Zap', damageType: 'bullet', trigger: 'bullet', amount: { const: 1 }, procChancePct: null, cooldown: null, extraTargets: null } as DamageProfile,
      ],
    });
    const r = fightDamage(ds, build('hero_haze', { abilities: [...locked], items: ['upgrade_zone'] }), 10);
    // weapon 50.0952 × (1.2 × 1.5 + 3.8) and the proc 9.5238 × (1.2 × 1.5 + 3.8) (W-G7)
    approx(r.gun, HAZE_DPS * 5.6 + HPS * 5.6);
    approx(r.spirit, 20, 9);
    approx(r.gun + r.spirit, r.total, 9);
  });
});

describe('the item profile lookup follows the dataset (M43)', () => {
  it('an item pushed into an items array already used is classed by its own profile (gun), not as spirit', () => {
    const ds = makeFixture();
    fightDamage(ds, build('hero_haze', { abilities: [...locked], items: ['upgrade_chain_lightning'] }), 10); // index the array
    addItem(ds, 'upgrade_zap', {
      slot: 'weapon',
      damage: [{ ...common, kind: 'on_hit_proc', id: 'zap', label: 'Zap', damageType: 'spirit', trigger: 'bullet', amount: { const: 1 }, procChancePct: null, cooldown: null, extraTargets: null } as DamageProfile],
    });
    const r = fightDamage(ds, build('hero_haze', { abilities: [...locked], items: ['upgrade_zap'] }), 10);
    approx(r.gun, HAZE_DPS * 5.3 + HPS * 5.3);
    expect(r.spirit).toBe(0);
    // an item replaced in place (same array, same length) is read afresh too
    const i = ds.items.findIndex((x) => x.key === 'upgrade_zap');
    const zap = ds.items[i]!;
    ds.items[i] = { ...zap, damage: [{ ...(zap.damage[0] as DamageProfile), trigger: 'ability_damage' } as DamageProfile] };
    ds.items.push(ds.items.splice(i, 1)[0]!); // same length, other index
    expect(fightDamage(ds, build('hero_haze', { abilities: [...locked], items: ['upgrade_zap'] }), 10).gun).toBeCloseTo(HAZE_DPS * 5.3, 6);
  });
});

describe('measure with a build type (M43)', () => {
  const ds = dagger();
  addItem(ds, 'upgrade_active', {
    activation: 'active',
    props: { AbilityCooldown: P('AbilityCooldown', 6) },
    damage: [{ ...common, kind: 'instant', id: 'boom', label: 'Boom', damageType: 'spirit', amount: { const: 100 }, hits: { const: 1 } }],
  });
  const input = build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'], items: ['upgrade_active', 'upgrade_chain_lightning'] });
  it('fight: spirit and gun are the class totals; any and absent are the total, exactly', () => {
    const f = fightDamage(ds, input, 10);
    expect(measure(ds, input, { kind: 'fight', windowSeconds: 10, damage: 'spirit' })).toBe(f.spirit);
    expect(measure(ds, input, { kind: 'fight', windowSeconds: 10, damage: 'gun' })).toBe(f.gun);
    expect(measure(ds, input, { kind: 'fight', windowSeconds: 10, damage: 'any' })).toBe(f.total);
    expect(measure(ds, input, { kind: 'fight', windowSeconds: 10 })).toBe(f.total);
    approx(f.spirit, 195 + 200, 9);
  });
  it('weapon and combo ignore damage', () => {
    const r = computeBuild(ds, input);
    for (const damage of ['gun', 'spirit', 'any'] as const) {
      expect(measure(ds, input, { kind: 'weapon', damage })).toBe(r.summary.weaponSustainedDps + r.summary.procSustainedDps);
      expect(measure(ds, input, { kind: 'combo', damage })).toBe(r.summary.fullComboDamage);
    }
  });
});

describe.skipIf(!hasDataset)('M43 on the live dataset', () => {
  const ds = hasDataset ? loadDataset() : (null as never);
  it('Infernus: ability rows are spirit and abilities; Toxic Bullets is gun; Spirit Burn is spirit, not abilities', () => {
    const input = build('hero_inferno', { boons: 20, abilities: [1, 1, 1, 'locked'], items: ['upgrade_toxic_bullets', 'upgrade_spirit_burn'] });
    const r = fightDamage(ds, input, 10);
    const abilityKeys = new Set(ds.abilities.filter((a) => a.heroKey === 'hero_inferno').map((a) => a.key));
    const of = (pred: (id: string) => boolean) => Object.entries(r.bySource).filter(([id]) => pred(id)).reduce((a, [, v]) => a + v, 0);
    const ab = of((id) => abilityKeys.has(id.split('.')[0]!));
    const toxic = of((id) => id.startsWith('upgrade_toxic_bullets.'));
    const burn = of((id) => id.startsWith('upgrade_spirit_burn.'));
    expect(ab).toBeGreaterThan(0);
    expect(toxic).toBeGreaterThan(0);
    expect(burn).toBeGreaterThan(0);
    approx(r.abilities, ab, 6);
    approx(r.gun, r.bySource.weapon! + toxic, 6);
    approx(r.spirit, ab + burn, 6);
    approx(r.gun + r.spirit, r.total, 6);
  });
  it('Alchemical Fire with its zone toggle on: the classes sum to the blended total', () => {
    const input = build('hero_haze', { boons: 20, abilities: [1, 1, 1, 'locked'], items: ['upgrade_thermal_detonator', 'upgrade_toxic_bullets'] });
    const r = fightDamage(ds, input, 10);
    expect(r.spirit).toBeGreaterThan(r.abilities);
    approx(r.gun + r.spirit, r.total, 6);
  });
});
