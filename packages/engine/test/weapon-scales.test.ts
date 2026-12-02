/**
 * Ability pass Stage 2, Task 4 (AE2, M54): weapon and melee scale types on ability values (gate rulings S1–S4).
 * - `melee`: base + coef × L, `heavy_melee`: base + coef × H, L and H the hero's light and heavy melee before mitigation exactly
 *   as the melee rows build them (M5, A17, A8, A23).
 * - `weapon_damage_increase` (S2, W1): base + coef × weapon_damage_pct (percent points); approximate, A158.
 * - `weapon_power` (S3, P1): B × burst × (1 + Σcoef / 100), B = per-bullet damage without flat weapon damage; the prop's base is
 *   not added; approximate, A159.
 * - `weapon_damage` (S4, D1): no numeric effect; approximate under A16.
 * Synthetic cases on the Haze fixture (light melee 50 + 1.58/boon, heavy 116 + 3.6656/boon, bullet 5.26 + 0.143/boon), then
 * the wiki's rendered card numbers on the real dataset (0 boons, no items).
 */
import { describe, expect, it } from 'vitest';
import type { Ability, BuildInputDraft, Dataset, DamageProfile, Item, Modifier, Scale, StatKey } from '@dbm/schema';
import { BuildInput, Dataset as DatasetSchema } from '@dbm/schema';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { computeBuild, fightDamage } from '../src/index.ts';
import { resolveValue } from '../src/resolve/index.ts';
import { resolveStats } from '../src/stats.ts';
import type { Owner } from '../src/types.ts';
import { build, hasDataset, loadDataset } from './helpers.ts';

const KEY = 'ability_sleep_dagger';
const sc = (type: Scale['type'], coef: number, multiply = false): Scale => ({ type, coef, multiply });
const prop = (key: string, base: number, scales: Scale[] = []) => ({ key, unit: 'flat' as const, label: null, cardType: null, conditional: false, value: { base, scales } });
const common = {
  condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
  falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
};
const hit = (id: string, propKey: string, damageType: DamageProfile['damageType']): DamageProfile =>
  ({ ...common, kind: 'instant', id, label: id, damageType, amount: { prop: propKey }, hits: { const: 1 } }) as DamageProfile;

/** A passive item with one self modifier of `value` on `stat` (cost 800; a vitality item adds no weapon investment). */
const statItem = (id: number, key: string, stat: StatKey, value: number, slot: Item['slot'] = 'vitality'): Item => ({
  id, key, name: key, slot, tier: 1, cost: 800, activation: 'passive', components: [],
  isImbue: false, image: null, description: null, sections: [], props: {}, damage: [], conditions: [],
  modifiers: [{ id: 'm', stat, target: 'self', value: { const: value }, scope: 'all', condition: null, minTier: 0, citation: null, assumptions: [], approximate: false } as Modifier],
  modelStatus: 'curated', modelNotes: null,
} as Item);

/**
 * The fixture with Sleep Dagger's props and rows replaced. Haze gets 5 bullets per burst and 0.5 heavy melee per spirit power
 * (so burst and the A8 heavy part matter). Items: melee % 20, heavy melee % 30 (vitality), flat weapon damage 10 (weapon: +9% investment at 800 souls).
 */
function withProps(props: ReturnType<typeof prop>[], rows: DamageProfile[], deltas: Ability['upgrades'][number]['deltas'][] = [{}, {}, {}]): Dataset {
  const ds = makeFixture();
  const h = ds.heroes[0]!;
  h.weapon.bulletsPerBurst = 5;
  h.spiritScaling.heavyMelee = 0.5;
  const a = ds.abilities[0]!;
  a.props = Object.fromEntries([...props, prop('AbilityCooldown', 10)].map((p) => [p.key, p]));
  a.upgrades = a.upgrades.map((u, i) => ({ ...u, deltas: deltas[i] ?? {} })) as Ability['upgrades'];
  a.modifiers = [];
  a.conditions = [];
  a.damage = rows;
  ds.items.push(statItem(1000000101, 'synth_melee', 'melee_damage_pct', 20), statItem(1000000102, 'synth_heavy', 'heavy_melee_damage_pct', 30), statItem(1000000103, 'synth_flat', 'flat_weapon_damage', 10, 'weapon'));
  return DatasetSchema.parse(ds);
}

function report(ds: Dataset, o: Partial<BuildInputDraft> & { tier?: 0 | 1 | 2 | 3; wd?: number; sp?: number } = {}) {
  const { tier = 0, wd = 0, sp = 0, ...rest } = o;
  return computeBuild(ds, build('hero_haze', {
    abilities: [tier, 'locked', 'locked', 'locked'],
    extra: { spiritPower: sp, weaponDamagePct: wd, fireRatePct: 0 },
    target: { maxHealth: 2500, currentHealthPct: 100, bulletResistPct: 0, spiritResistPct: 0, meleeResistPct: 0, critReductionPct: 0 },
    ...rest,
  }));
}
const rowOf = (r: ReturnType<typeof report>, id: string) => {
  const x = r.sources.find((s) => s.id === `${KEY}.${id}`);
  expect(x, id).toBeDefined();
  return x!;
};

describe('M54 melee (S1): base + coef × L', () => {
  const ds = withProps([prop('Kick', 10, [sc('melee', 1.2)])], [hit('kick', 'Kick', 'melee')]);
  it('no items, 0 boons: 10 + 1.2 × 50 = 70, not approximate, no A16', () => {
    const x = rowOf(report(ds), 'kick');
    expect(x.perHit.raw).toBeCloseTo(70, 9);
    expect(x.approximate).toBe(false);
    expect(x.assumptions).not.toContain('A16');
  });
  it('2 boons: L = 50 + 2 × 1.58 = 53.16, so 10 + 1.2 × 53.16 = 73.792', () => {
    expect(rowOf(report(ds, { boons: 2 }), 'kick').perHit.raw).toBeCloseTo(73.792, 9);
  });
  it('weapon 40% (at 50%) and melee 20%: L = 50 × 1.2 × 1.2 = 72, so 10 + 86.4 = 96.4 (A17, approximate)', () => {
    const r = report(ds, { wd: 40, items: ['synth_melee'] });
    const x = rowOf(r, 'kick');
    expect(x.perHit.raw).toBeCloseTo(96.4, 9);
    expect(x.assumptions).toContain('A17');
    expect(x.approximate).toBe(true);
    // the scale reads exactly the light melee row's figure (one helper), and is not multiplied by weapon % or melee % again
    const light = r.sources.find((s) => s.id === 'melee.light')!;
    expect(light.perHit.raw).toBeCloseTo(72, 9);
    expect(x.perHit.raw).toBeCloseTo(10 + 1.2 * light.perHit.raw, 9);
  });
  it('mitigation afterwards by the row (melee: bullet and melee resist): 70 × 0.8 × 0.9', () => {
    const r = report(ds, { target: { maxHealth: 2500, currentHealthPct: 100, bulletResistPct: 20, spiritResistPct: 0, meleeResistPct: 10, critReductionPct: 0 } });
    expect(rowOf(r, 'kick').perHit.final).toBeCloseTo(70 * (1 - (1 - 0.8 * 0.9)), 9);
  });
});

describe('M54 heavy_melee (S1): base + coef × H', () => {
  const ds = withProps([prop('Slam', 0, [sc('heavy_melee', 0.55)])], [hit('slam', 'Slam', 'melee')]);
  it('SP 50, weapon 40%, melee 20%, heavy 30%: H = (116 + 0.5 × 50) × 1.2 × 1.5 = 253.8, so 0.55 × 253.8 = 139.59', () => {
    const r = report(ds, { sp: 50, wd: 40, items: ['synth_melee', 'synth_heavy'] });
    const x = rowOf(r, 'slam');
    expect(x.perHit.raw).toBeCloseTo(139.59, 9);
    expect(x.assumptions).toEqual(expect.arrayContaining(['A17', 'A8', 'A23']));
    const heavy = r.sources.find((s) => s.id === 'melee.heavy')!;
    expect(x.perHit.raw).toBeCloseTo(0.55 * heavy.perHit.raw, 9);
  });
  it('no items: 0.55 × 116 = 63.8, not approximate', () => {
    const x = rowOf(report(ds), 'slam');
    expect(x.perHit.raw).toBeCloseTo(63.8, 9);
    expect(x.approximate).toBe(false);
  });
});

describe('M54 weapon_damage_increase (S2, W1): base + coef × weapon %', () => {
  const ds = withProps([prop('Blast', 60, [sc('weapon_damage_increase', 0.7)])], [hit('blast', 'Blast', 'bullet')]);
  it('weapon 50%: 60 + 0.7 × 50 = 95, approximate with A158 (not A16); no boons', () => {
    const x = rowOf(report(ds, { wd: 50, boons: 3 }), 'blast');
    expect(x.perHit.raw).toBeCloseTo(95, 9);
    expect(x.approximate).toBe(true);
    expect(x.assumptions).toContain('A158');
    expect(x.assumptions).not.toContain('A16');
  });
  it('weapon % from an item and the investment count (800 souls: +9%), flat weapon damage does not: 60 + 0.7 × 9 = 66.3', () => {
    expect(rowOf(report(ds, { items: ['synth_flat'] }), 'blast').perHit.raw).toBeCloseTo(66.3, 9);
  });
  it('a bullet row is not multiplied by weapon % again (raw = the scaled amount)', () => {
    expect(rowOf(report(ds, { wd: 100 }), 'blast').perHit.raw).toBeCloseTo(130, 9);
  });
});

describe('M54 weapon_power (S3, P1): B × burst × (1 + Σcoef / 100), the base not added', () => {
  const ds = withProps(
    [prop('Min', 5, [sc('weapon_power', 10)]), prop('Max', 5, [sc('weapon_power', 110)])],
    [hit('min', 'Min', 'spirit'), hit('max', 'Max', 'spirit')],
    [{}, {}, { Max: { op: 'add', value: 0, scales: [sc('weapon_power', 40)] } }],
  );
  it('no items: 5.26 × 5 × 1.1 = 28.93 and 5.26 × 5 × 2.1 = 55.23; approximate, A159', () => {
    const r = report(ds);
    expect(rowOf(r, 'min').perHit.raw).toBeCloseTo(28.93, 9);
    expect(rowOf(r, 'max').perHit.raw).toBeCloseTo(55.23, 9);
    expect(rowOf(r, 'min').assumptions).toContain('A159');
    expect(rowOf(r, 'min').approximate).toBe(true);
  });
  it('an upgrade that appends a scale: T3 Max = 5.26 × 5 × 2.5 = 65.75', () => {
    expect(rowOf(report(ds, { tier: 3 }), 'max').perHit.raw).toBeCloseTo(65.75, 9);
  });
  it('boons and weapon % count, flat weapon damage does not: 2 boons, weapon 20% + 9% investment, +10 flat', () => {
    const b = (5.26 + 2 * 0.143) * 1.29;
    expect(rowOf(report(ds, { boons: 2, wd: 20, items: ['synth_flat'] }), 'min').perHit.raw).toBeCloseTo(b * 5 * 1.1, 9);
  });
});

describe('M54 weapon_damage (S4, D1): a marker, no numeric effect', () => {
  const ds = withProps([prop('Bonus', 95, [sc('power_increase', 3.6), sc('weapon_damage', 1)])], [hit('bonus', 'Bonus', 'pure')]);
  it('base + boon scaling only, approximate with A16 noted', () => {
    const x = rowOf(report(ds, { wd: 50, boons: 2 }), 'bonus');
    expect(x.perHit.raw).toBeCloseTo(95 + 7.2, 9);
    expect(x.assumptions).toContain('A16');
    expect(x.approximate).toBe(true);
  });
});

describe('M54 upgrades: the T3 switch from light to heavy melee (Rend shape)', () => {
  const ds = withProps(
    [prop('Damage', 0, [sc('melee', 1.2)]), prop('DamageHeavyMelee', 0, [sc('heavy_melee', 0)])],
    [hit('light', 'Damage', 'melee'), hit('heavy', 'DamageHeavyMelee', 'melee')],
    [{}, {}, { Damage: { op: 'add', value: 0, scales: [sc('melee', 0, true)] }, DamageHeavyMelee: { op: 'add', value: 0, scales: [sc('heavy_melee', 0.55)] } }],
  );
  it('T0: 1.2 × 50 = 60 and 0; T3: 0 and 0.55 × 116 = 63.8', () => {
    const t0 = report(ds);
    expect(rowOf(t0, 'light').perHit.raw).toBeCloseTo(60, 9);
    expect(rowOf(t0, 'heavy').perHit.raw).toBe(0);
    const t3 = report(ds, { tier: 3 });
    expect(rowOf(t3, 'light').perHit.raw).toBe(0);
    expect(rowOf(t3, 'heavy').perHit.raw).toBeCloseTo(63.8, 9);
  });
});

describe('M54: heroes without these scales are unchanged by weapon and melee stats (only their weapon and melee rows move)', () => {
  const ds = withProps([prop('Hit', 65, [sc('spirit', 2.2)])], [hit('hit', 'Hit', 'spirit')]);
  it('a spirit-scaled row reads the same with weapon % and melee %', () => {
    const a = rowOf(report(ds, { sp: 20 }), 'hit');
    const b = rowOf(report(ds, { sp: 20, wd: 60, items: ['synth_melee', 'synth_heavy', 'synth_flat'] }), 'hit');
    expect(b.perHit).toEqual(a.perHit);
    expect(b.approximate).toBe(a.approximate);
  });
});

describe('M54 assumption propagation: a weapon %, melee % or heavy melee % modifier reaches a row through its scale, whatever its damage type', () => {
  /** A passive item with one tagged modifier (assumption A99, approximate) of `scope` on `stat`; `cooldown` gives it an AbilityCooldown prop. */
  const tagged = (id: number, key: string, stat: StatKey, scope: Modifier['scope'], cooldown = false): Item => {
    const it = statItem(id, key, stat, 30); // vitality: no weapon investment
    it.modifiers = [{ ...it.modifiers[0]!, scope, assumptions: ['A99'], approximate: true }];
    if (cooldown) it.props = { AbilityCooldown: { ...prop('AbilityCooldown', 5), unit: 'seconds' } };
    return it;
  };
  const withTagged = (props: ReturnType<typeof prop>[], rows: DamageProfile[]): Dataset => {
    const ds = withProps(props, rows);
    ds.items.push(
      tagged(1000000201, 'synth_wd_tag', 'weapon_damage_pct', 'weapon'),
      tagged(1000000202, 'synth_melee_tag', 'melee_damage_pct', 'melee'),
      tagged(1000000203, 'synth_heavy_tag', 'heavy_melee_damage_pct', 'melee'),
      tagged(1000000204, 'synth_heavy_cd', 'heavy_melee_damage_pct', 'melee', true),
    );
    return DatasetSchema.parse(ds);
  };
  it('a spirit-typed weapon_power row gets a weapon-scoped weapon % modifier\'s assumptions (Intensifying Magazine shape)', () => {
    const ds = withTagged([prop('Max', 5, [sc('weapon_power', 110)])], [hit('max', 'Max', 'spirit')]);
    expect(rowOf(report(ds, { items: ['synth_wd_tag'] }), 'max').assumptions).toContain('A99');
  });
  it('a spirit-typed weapon_damage_increase row and a pure-typed melee row get them; a plain spirit row does not', () => {
    const ds = withTagged(
      [prop('Blast', 60, [sc('weapon_damage_increase', 0.7)]), prop('Kick', 10, [sc('melee', 1.2)]), prop('Slam', 0, [sc('heavy_melee', 0.55)]), prop('Hit', 65, [sc('spirit', 2.2)])],
      [hit('blast', 'Blast', 'spirit'), hit('kick', 'Kick', 'pure'), hit('slam', 'Slam', 'spirit'), hit('hit', 'Hit', 'spirit')],
    );
    const r = report(ds, { items: ['synth_wd_tag'] });
    expect(rowOf(r, 'blast').assumptions).toContain('A99');
    expect(rowOf(r, 'kick').assumptions).toContain('A99');
    expect(rowOf(r, 'hit').assumptions).not.toContain('A99');
    const m = report(ds, { items: ['synth_melee_tag'] });
    expect(rowOf(m, 'kick').assumptions).toContain('A99');
    expect(rowOf(m, 'slam').assumptions).toContain('A99');
    expect(rowOf(m, 'blast').assumptions).not.toContain('A99');
    const h = report(ds, { items: ['synth_heavy_tag'] });
    expect(rowOf(h, 'slam').assumptions).toContain('A99');
    expect(rowOf(h, 'slam').approximate).toBe(true);
    expect(rowOf(h, 'kick').assumptions).not.toContain('A99');
  });
  it('S18 (A160): a heavy melee % from an item with its own cooldown (Melee Charge shape) marks a heavy_melee-scaled value', () => {
    const ds = withTagged([prop('Slam', 0, [sc('heavy_melee', 0.55)]), prop('Kick', 10, [sc('melee', 1.2)])], [hit('slam', 'Slam', 'spirit'), hit('kick', 'Kick', 'melee')]);
    const r = report(ds, { items: ['synth_heavy_cd'] });
    expect(rowOf(r, 'slam').assumptions).toContain('A160');
    expect(rowOf(r, 'slam').approximate).toBe(true);
    // the arithmetic is kept: 0.55 × 116 × 1.3
    expect(rowOf(r, 'slam').perHit.raw).toBeCloseTo(0.55 * 116 * 1.3, 9);
    expect(rowOf(r, 'kick').assumptions).not.toContain('A160'); // light melee does not read heavy melee %
    // a heavy melee % with no cooldown of its own: no A160
    expect(rowOf(report(ds, { items: ['synth_heavy_tag'] }), 'slam').assumptions).not.toContain('A160');
    expect(rowOf(report(ds), 'slam').assumptions).not.toContain('A160');
  });
});

describe('M54 rowDuration: a product duration with a duration-scaled factor is lengthened by ability duration %', () => {
  it('an ability duration % item with an assumption reaches the dot through the product factor', () => {
    const dot = { ...common, kind: 'dot', id: 'burn', label: 'burn', damageType: 'spirit', dps: { const: 10 }, duration: { product: [{ prop: 'Dur' }, { const: 2 }] }, tickInterval: null } as DamageProfile;
    const ds = withProps([prop('Dur', 3, [sc('duration', 1)])], [dot]);
    const it = statItem(1000000301, 'synth_dur', 'ability_duration_pct', 20);
    it.modifiers = [{ ...it.modifiers[0]!, assumptions: ['A99'], approximate: true }];
    ds.items.push(it);
    const r = report(DatasetSchema.parse(ds), { items: ['synth_dur'] });
    const x = rowOf(r, 'burn');
    expect(x.perUse).toBeCloseTo(10 * 3 * 1.2 * 2, 9);
    expect(x.assumptions).toContain('A99');
    expect(x.approximate).toBe(true);
  });
});

// ── the wiki's rendered card numbers on the real dataset (0 boons, no items) ──
describe.skipIf(!hasDataset)('M54 on the real dataset: card numbers (stage2-research § 2)', () => {
  const ds = hasDataset ? loadDataset() : (null as unknown as Dataset);
  /** A prop of an ability at a tier, resolved with the build's own context (as the engine resolves every ability prop). */
  function value(heroKey: string, abilityKey: string, propKey: string, tier: 0 | 1 | 2 | 3 = 0, o: Partial<BuildInputDraft> = {}) {
    const hero = ds.heroes.find((h) => h.key === heroKey)!;
    const a = ds.abilities.find((x) => x.key === abilityKey)!;
    const input = BuildInput.parse(build(heroKey, o));
    const { ctx } = resolveStats({ dataset: ds, hero, input, items: [], active: [] });
    const owner: Owner = { kind: 'ability', key: a.key, name: a.name, props: a.props, upgrades: a.upgrades, state: tier, slot: a.slot, modelStatus: a.modelStatus, modelNotes: a.modelNotes, conditions: a.conditions, damage: a.damage, modifiers: a.modifiers };
    return resolveValue(owner, { prop: propKey }, ctx);
  }
  const H = (k: string) => ds.heroes.find((h) => h.key === k)!.base;
  it('Rend Damage = 1.2 × 51.5 = 61.8', () => expect(value('hero_drifter', 'drifter_blood_blast', 'Damage').value).toBeCloseTo(61.8, 9));
  it('Bashdown MeleeDamage = 0.9 × 50 = 45', () => expect(value('hero_punkgoat', 'ability_punkgoat_ult', 'MeleeDamage').value).toBeCloseTo(45, 9));
  it('Exploding Uppercut UppercutDamage = 0.01 + 63 = 63.01', () => expect(value('hero_bebop', 'citadel_ability_uppercut', 'UppercutDamage').value).toBeCloseTo(63.01, 9));
  it('Kinetic Carbine Min = 7.07 × 5 × 1.1 = 38.885, Max = 7.07 × 5 × 2.1 = 74.235, T3 Max = 7.07 × 5 × 2.5 = 88.375', () => {
    expect(value('hero_chrono', 'citadel_ability_chrono_kinetic_carbine', 'MinBonusBulletDamage').value).toBeCloseTo(38.885, 9);
    expect(value('hero_chrono', 'citadel_ability_chrono_kinetic_carbine', 'MaxBonusBulletDamage').value).toBeCloseTo(74.235, 9);
    expect(value('hero_chrono', 'citadel_ability_chrono_kinetic_carbine', 'MaxBonusBulletDamage', 3).value).toBeCloseTo(88.375, 9);
  });
  it('Gutshot Damage at weapon damage 50% = 60 + 0.7 × 50 = 95', () => {
    expect(value('hero_priest', 'ability_priest_knockback', 'Damage', 0, { extra: { spiritPower: 0, weaponDamagePct: 50, fireRatePct: 0 } }).value).toBeCloseTo(95, 9);
  });
  it('Rend T3: DamageHeavyMelee = 0.55 × Drifter heavy melee (120) = 66, Damage = 0', () => {
    expect(value('hero_drifter', 'drifter_blood_blast', 'DamageHeavyMelee', 3).value).toBeCloseTo(0.55 * H('hero_drifter').heavyMelee, 9);
    expect(value('hero_drifter', 'drifter_blood_blast', 'Damage', 3).value).toBe(0);
  });
  it('Puddle Punch T3: DamageHeavyMelee = 40 + 0.6 × Viscous heavy melee (116) = 109.6, Damage = 0', () => {
    expect(value('hero_viscous', 'viscous_telepunch', 'DamageHeavyMelee', 3).value).toBeCloseTo(40 + 0.6 * H('hero_viscous').heavyMelee, 9);
    expect(value('hero_viscous', 'viscous_telepunch', 'Damage', 3).value).toBe(0);
  });
  it('the auto rows that now read these scales: Grapple Arm 0.7 × 63 = 44.1, Leaping Slash base + 0.8 × 63', () => {
    const r = computeBuild(ds, build('hero_bebop'));
    expect(r.sources.find((s) => s.id === 'citadel_ability_hook.damage')!.perHit.raw).toBeCloseTo(44.1, 9);
    const calico = ds.abilities.find((a) => a.key === 'ability_nano_dash')!.props.ImpactDamage!.value.base;
    const rc = computeBuild(ds, build('hero_nano'));
    expect(rc.sources.find((s) => s.id === 'ability_nano_dash.impact_damage')!.perHit.raw).toBeCloseTo(calico + 0.8 * 63, 9);
  });
  it('the unmodelled values list reads them too (Scrap Grenade DamagePerShrapnel = 60 + 0.6 × weapon %)', () => {
    const r = computeBuild(ds, build('hero_ratking', { extra: { spiritPower: 0, weaponDamagePct: 50, fireRatePct: 0 } }));
    const u = r.unmodelled.find((x) => x.origin.key === 'ability_ratking_scrap_grenade')!;
    expect(u.values.find((v) => v.key === 'DamagePerShrapnel')!.value).toBeCloseTo(90, 9);
  });
});

describe.skipIf(!hasDataset)('M54 regression pins: heroes with no weapon or melee scale on any row are bit-identical', () => {
  // recorded on the engine before M54 (HEAD a3da155) with data/dataset.json: 12 boons, all T3, a 15 s fight; with and without
  // Melee Charge, Colossus, Titan Round and Crushing Fists (weapon %, melee %, heavy melee %)
  const ds = hasDataset ? loadDataset() : (null as unknown as Dataset);
  const items = ['upgrade_melee_charge', 'upgrade_colossus', 'upgrade_titan_round', 'upgrade_crushing_fists'];
  const pins: Array<[string, string[], number, number, number]> = [
    ['hero_warden', [], 2365.2809408, 1467.0889407999998, 79.633134],
    ['hero_warden', items, 3668.016358188092, 1467.0889407999998, 197.72907172200001],
    ['hero_inferno', [], 1360.9651815999998, 926.7011816, 64.9904112],
    ['hero_inferno', items, 2638.1723175999996, 926.7011816, 161.3711910096],
    ['hero_haze', [], 742.3839999999998, 78.2, 66.43802879999998],
    ['hero_haze', items, 2096.397696, 78.2, 164.96562551039997],
  ];
  for (const [hero, its, fight, combo, dps] of pins) {
    it(`${hero} ${its.length} items: fight ${fight}, combo ${combo}, weapon ${dps}`, () => {
      const d = build(hero, { boons: 12, abilities: [3, 3, 3, 3], items: its });
      const r = computeBuild(ds, d);
      expect(fightDamage(ds, d, 15).total).toBe(fight);
      expect(r.summary.fullComboDamage).toBe(combo);
      expect(r.summary.weaponDps).toBe(dps);
    });
  }
});
