import { describe, expect, it } from 'vitest';
import type { ConditionDef, Dataset, Item, Modifier } from '@dbm/schema';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { computeBuild } from '../src/index.ts';
import { combineMultiplicative, critMultiplier, damageTakenFactor, falloffScale } from '../src/mitigation.ts';
import { resolveValue } from '../src/resolve/index.ts';
import { NO_WEAPON_SCALE } from '../src/types.ts';
import type { Owner } from '../src/types.ts';
import { build } from './helpers.ts';

const ctx = (sp: number) => ({ sp, boons: 0, durationPct: 0, rangePct: 0, cooldownPct: 0, charges: 0, weapon: NO_WEAPON_SCALE });
const owner = (props: Owner['props'], upgrades: Owner['upgrades'] = [], state = 0): Owner => ({
  kind: 'ability', key: 'x', name: 'x', props, upgrades, state, slot: 1, modelStatus: 'curated', modelNotes: null,
  conditions: [], damage: [], modifiers: [],
});
const prop = (base: number, coef?: number) => ({
  key: 'P', unit: 'flat' as const, label: null, cardType: null, conditional: false,
  value: { base, scales: coef === undefined ? [] : [{ type: 'spirit' as const, coef, multiply: false }] },
});

describe('wiki worked examples', () => {
  it('W1 Flog 65 + 0.8 SP at 20 SP = 81', () => {
    expect(resolveValue(owner({ P: prop(65, 0.8) }), { prop: 'P' }, ctx(20)).value).toBeCloseTo(81, 6);
  });
  it('W2 Tesla 33 + 0.19 SP at 76 SP = 47.44', () => {
    expect(resolveValue(owner({ P: prop(33, 0.19) }), { prop: 'P' }, ctx(76)).value).toBeCloseTo(47.44, 6);
  });
  it('W3 resist 40 and 20 = 52', () => {
    expect(combineMultiplicative([40, 20])).toBeCloseTo(52, 9);
  });
  it('W4 shred 25 and 20 vs 52 = x0.88', () => {
    const shred = combineMultiplicative([25, 20]);
    expect(shred).toBeCloseTo(40, 9);
    expect(damageTakenFactor(52, shred)).toBeCloseTo(0.88, 9);
  });
  it('W5 negative resistance x1.2', () => {
    expect(damageTakenFactor(30, 50)).toBeCloseTo(1.2, 9);
  });
  it('W6 additive pool and parry via the pipeline', () => {
    const ds = makeFixture();
    // Sleep Dagger 65 + 2.2 SP, no SP: raw 65, spirit damage.
    const base = computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] }));
    const dagger = base.sources.find((s) => s.id === 'ability_sleep_dagger.hit')!;
    expect(dagger.perHit.final).toBeCloseTo(65, 6);
    const parried = computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'], conditions: { 'global.target_parried': true } }));
    expect(parried.sources.find((s) => s.id === 'ability_sleep_dagger.hit')!.perHit.final).toBeCloseTo(65 * 1.25, 6);
    // additive pool: add an amp_additive -30 and +20 enemy modifier to a cloned dataset
    const d2 = makeFixture();
    const a = d2.abilities[0]!;
    const mk = (id: string, v: number) => ({
      id, stat: 'amp_additive' as const, target: 'enemy' as const, value: { const: v }, scope: 'all' as const,
      condition: null, minTier: 0, citation: 'damage_amplification' as const, assumptions: [], approximate: false,
    });
    a.modifiers.push(mk('a1', -30));
    const r1 = computeBuild(d2, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] }));
    expect(r1.sources.find((s) => s.id === 'ability_sleep_dagger.hit')!.perHit.final).toBeCloseTo(45.5, 6);
    a.modifiers.push(mk('a2', 20));
    const r2 = computeBuild(d2, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] }));
    expect(r2.sources.find((s) => s.id === 'ability_sleep_dagger.hit')!.perHit.final).toBeCloseTo(58.5, 6);
  });
  it('W7 crit mult with -20 scale = 1.52', () => {
    expect(critMultiplier(-20, 0)).toBeCloseTo(1.52, 9);
  });
  it('W8 falloff', () => {
    const f = { startRange: 19.99, endRange: 46, startScale: 1, endScale: 0.1, bias: 0.5 };
    expect(falloffScale(f, 33)).toBeCloseTo(0.549827, 5);
    expect(falloffScale(f, 10)).toBe(1);
    expect(falloffScale(f, 50)).toBe(0.1);
  });
  it('W9 upgrade deltas', () => {
    const tier = (t: 1 | 2 | 3, d: Record<string, { op: 'add'; value: number; scales: Array<{ type: 'spirit'; coef: number; multiply: boolean }> }>) =>
      ({ tier: t, cost: ({ 1: 1, 2: 2, 3: 5 } as const)[t], deltas: d, description: null });
    const ups = [
      tier(1, { P: { op: 'add', value: 5, scales: [] } }),
      tier(2, { P: { op: 'add', value: 0, scales: [{ type: 'spirit', coef: 0.4, multiply: false }] } }),
      tier(3, {}),
    ] as unknown as Owner['upgrades'];
    expect(resolveValue(owner({ P: prop(10) }, ups, 2), { prop: 'P' }, ctx(10)).value).toBeCloseTo(19, 9);
    expect(resolveValue(owner({ P: prop(10) }, ups, 1), { prop: 'P' }, ctx(10)).value).toBeCloseTo(15, 9);
  });
  it('W10 ability points and unlocks', () => {
    const ds = makeFixture();
    ds.levels = [
      { level: 0, souls: 0, boons: 0, abilityUnlocks: 1, abilityPoints: 0 },
      { level: 1, souls: 1, boons: 1, abilityUnlocks: 1, abilityPoints: 1 },
      { level: 2, souls: 2, boons: 2, abilityUnlocks: 2, abilityPoints: 1 },
      { level: 3, souls: 3, boons: 3, abilityUnlocks: 2, abilityPoints: 2 },
    ];
    const codes = (abilities: any) => computeBuild(ds, build('hero_haze', { boons: 3, abilities })).warnings.map((w) => w.code);
    expect(codes([1, 0, 'locked', 'locked'])).toEqual([]);
    expect(codes([2, 0, 'locked', 'locked'])).toContain('ability_points_exceeded');
    expect(codes([0, 0, 0, 'locked'])).toContain('ability_unlocks_exceeded');
  });
});

/* ───────── Task 3 additions (docs/mechanics.md M14-M21) ───────── */

type Props = Item['props'];
const P = (key: string, base: number, scales: Array<{ type: 'spirit' | 'cooldown'; coef: number }> = []) => ({
  key, unit: 'flat' as const, label: null, cardType: null, conditional: false,
  value: { base, scales: scales.map((s) => ({ ...s, multiply: false })) },
});
const mod = (id: string, stat: Modifier['stat'], value: number, extra: Partial<Modifier> = {}): Modifier => ({
  id, stat, target: 'self', value: { const: value }, scope: 'all', condition: null, minTier: 0,
  citation: null, assumptions: [], approximate: false, ...extra,
});
/** A synthetic item added to a fresh fixture dataset. */
function withItem(key: string, o: Partial<Item> & { props?: Props }): { ds: Dataset; key: string } {
  const ds = makeFixture();
  ds.items.push({
    id: 2000000000 + ds.items.length, key, name: key, slot: 'weapon', tier: 1, cost: 500, activation: 'passive', components: [],
    isImbue: false, image: null, description: null, sections: [], props: {}, modifiers: [], damage: [], conditions: [],
    modelStatus: 'curated', modelNotes: null, ...o,
  } as Item);
  return { ds, key };
}
const ctxCond = (id: string, source: 'distance' | 'targetHealthPct', op: 'lt' | 'lte' | 'gt' | 'gte', threshold: number): ConditionDef =>
  ({ kind: 'context', id, label: id, source, op, threshold: { const: threshold } });
/** Item whose +25% weapon damage needs the context condition. */
function ctxItem(c: ConditionDef) {
  return withItem('upgrade_ctx', { conditions: [c], modifiers: [mod('bonus', 'weapon_damage_pct', 25, { condition: c.id, scope: 'weapon' })] });
}
const wd = (ds: Dataset, input: Parameters<typeof build>[1]) => computeBuild(ds, build('hero_haze', { items: ['upgrade_ctx'], ...input })).stats.weapon_damage_pct.value;

describe('M14 context conditions (E1)', () => {
  it('distance lte is on at the threshold and off just above', () => {
    const { ds } = ctxItem(ctxCond('item.upgrade_ctx.close', 'distance', 'lte', 15));
    expect(wd(ds, { combat: { distanceMeters: 15, headshotRate: 0 } })).toBe(25);
    expect(wd(ds, { combat: { distanceMeters: 15.01, headshotRate: 0 } })).toBe(0);
  });
  it('strict ops: distance gt is off at the threshold, on just above; lt is off at the threshold', () => {
    const gt = ctxItem(ctxCond('item.upgrade_ctx.far', 'distance', 'gt', 15)).ds;
    expect(wd(gt, { combat: { distanceMeters: 15, headshotRate: 0 } })).toBe(0);
    expect(wd(gt, { combat: { distanceMeters: 15.01, headshotRate: 0 } })).toBe(25);
    const lt = ctxItem(ctxCond('item.upgrade_ctx.near', 'distance', 'lt', 15)).ds;
    expect(wd(lt, { combat: { distanceMeters: 15, headshotRate: 0 } })).toBe(0);
    expect(wd(lt, { combat: { distanceMeters: 14.99, headshotRate: 0 } })).toBe(25);
  });
  it('targetHealthPct gte: on at 100 and at the threshold, off below; health 0 does not throw', () => {
    const { ds } = ctxItem(ctxCond('item.upgrade_ctx.healthy', 'targetHealthPct', 'gte', 50));
    const at = (pct: number) => wd(ds, { target: { currentHealthPct: pct } as never });
    expect(at(100)).toBe(25);
    expect(at(50)).toBe(25);
    expect(at(49.9)).toBe(0);
    expect(() => at(0)).not.toThrow();
    expect(at(0)).toBe(0);
  });
  it('user input for a context condition is ignored, with no warning', () => {
    const { ds } = ctxItem(ctxCond('item.upgrade_ctx.close', 'distance', 'lte', 15));
    const far = { combat: { distanceMeters: 30, headshotRate: 0 } };
    const forcedOn = computeBuild(ds, build('hero_haze', { items: ['upgrade_ctx'], ...far, conditions: { 'item.upgrade_ctx.close': true } }));
    expect(forcedOn.stats.weapon_damage_pct.value).toBe(0);
    expect(forcedOn.warnings.map((w) => w.code)).not.toContain('unknown_condition');
    const forcedOff = computeBuild(ds, build('hero_haze', { items: ['upgrade_ctx'], conditions: { 'item.upgrade_ctx.close': false } }));
    expect(forcedOff.stats.weapon_damage_pct.value).toBe(25);
  });
  it('a context condition never multiplies by stacks', () => {
    const { ds } = ctxItem(ctxCond('item.upgrade_ctx.close', 'distance', 'lte', 15));
    expect(wd(ds, { conditions: { 'item.upgrade_ctx.close': 7 } })).toBe(25);
  });
  it('the threshold may be a prop of the owner', () => {
    const c: ConditionDef = { kind: 'context', id: 'item.upgrade_ctx.close', label: 'x', source: 'distance', op: 'lte', threshold: { prop: 'Range' } };
    const { ds } = withItem('upgrade_ctx', { props: { Range: P('Range', 12) }, conditions: [c], modifiers: [mod('bonus', 'weapon_damage_pct', 25, { condition: c.id, scope: 'weapon' })] });
    expect(wd(ds, { combat: { distanceMeters: 12, headshotRate: 0 } })).toBe(25);
    expect(wd(ds, { combat: { distanceMeters: 12.5, headshotRate: 0 } })).toBe(0);
  });
});

describe('M15 summary.procDps', () => {
  const procProfile = (id: string, trigger: 'bullet' | 'headshot' | 'melee', extra = {}) => ({
    kind: 'on_hit_proc' as const, id, label: id, damageType: 'spirit' as const, trigger, amount: { const: 100 }, procChancePct: { const: 10 },
    cooldown: null, extraTargets: null, condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
    falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true, ...extra,
  });
  it('sums bullet procs and build-ups, not actives, melee procs or chains', () => {
    const { ds } = withItem('upgrade_procs', {
      props: { AbilityCooldown: P('AbilityCooldown', 10) },
      damage: [
        procProfile('bullet', 'bullet'),
        procProfile('head', 'headshot'),
        procProfile('melee', 'melee'),
        procProfile('chain', 'bullet', { extraTargets: { const: 4 }, amount: { const: 1000 }, procChancePct: { const: 1 } }),
        { ...procProfile('active', 'bullet'), kind: 'instant', amount: { const: 500 }, hits: { const: 1 } } as never,
        {
          kind: 'build_up', id: 'meter', label: 'meter', damageType: 'spirit', perHitPct: { const: 20 }, trigger: 'bullet', onTrigger: 'active',
          condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
        },
      ],
    });
    const r = computeBuild(ds, build('hero_haze', { items: ['upgrade_procs'], combat: { distanceMeters: 0, headshotRate: 0.5 } }));
    const hps = 9.5238; // Haze rounds per second, 1 pellet
    const bullet = hps * 0.1 * 100; // 95.238
    const head = hps * 0.5 * 0.1 * 100; // 47.619
    const chain = hps * 0.01 * 1000; // main-target part of the chain proc: 95.238
    const meterSust = ((25 / (25 / hps + 2.35)) / 5) * 500; // build-up over the reload cycle: 20% per hit = 5 shots, triggers the 500 instant
    const meterFiring = (hps / 5) * 500; // build-up while firing
    expect(r.summary.procDps).toBeCloseTo(bullet + head + chain + meterFiring, 3); // firing time base only
    expect(r.summary.procSustainedDps).toBeCloseTo(bullet + head + chain + meterSust, 3); // plain procs carry their rate, the build-up its sustained one
    expect(r.sources.find((x) => x.id === 'upgrade_procs.chain')!.extraTargets).not.toBeNull();
  });
  it('counts build-up damage through its onTrigger profile, capped by the effect duration (A24)', () => {
    const base = {
      damageType: 'spirit' as const, condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
      falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
    };
    const mk = (duration: number, pct: number) => withItem('upgrade_bu', {
      damage: [
        { ...base, kind: 'build_up', id: 'meter', label: 'meter', perHitPct: { const: 20 }, trigger: 'bullet', onTrigger: 'bleed' },
        { ...base, kind: 'percent_health', id: 'bleed', label: 'bleed', percentPerSecond: { const: pct }, of: 'max', duration: { const: duration }, tickInterval: null },
      ] as never,
    }).ds;
    const hps = 9.5238;
    const sustHps = 25 / (25 / 9.5238 + 2.35); // bullets per second over the reload cycle
    // cap binds: 2%/s of 2500 = 50/s for 4 s = 200 per trigger; 1/4 per second < hps / 5
    const capped = computeBuild(mk(4, 2), build('hero_haze', { items: ['upgrade_bu'] }));
    const bu = capped.sources.find((x) => x.id === 'upgrade_bu.meter')!;
    expect(bu.shotsToTrigger).toBe(5);
    expect(bu.perSecond).toBeCloseTo(0.25 * 200, 6);
    expect(bu.sustainedPerSecond).toBeCloseTo(0.25 * 200, 6);
    expect(bu.assumptions).toContain('A24');
    expect(capped.summary.procDps).toBeCloseTo(50, 6); // the bleed row isn't added again
    expect(capped.summary.procSustainedDps).toBeCloseTo(50, 6);
    // cap doesn't bind: 50%/s of 2500 for 0.1 s = 125 per trigger
    const free = computeBuild(mk(0.1, 50), build('hero_haze', { items: ['upgrade_bu'] }));
    const bu2 = free.sources.find((x) => x.id === 'upgrade_bu.meter')!;
    expect(bu2.perSecond).toBeCloseTo((hps / 5) * 125, 3);
    expect(bu2.sustainedPerSecond).toBeCloseTo((sustHps / 5) * 125, 3);
    expect(free.summary.procDps).toBeCloseTo((hps / 5) * 125, 3); // firing: the build-up's perSecond
    expect(free.summary.procSustainedDps).toBeCloseTo((sustHps / 5) * 125, 3);
  });
  it('is the Tesla perSecond on the fixture: min(9.5238 x 0.15, 1/0.2) x 33', () => {
    const r = computeBuild(makeFixture(), build('hero_haze', { items: ['upgrade_chain_lightning'] }));
    expect(r.summary.procDps).toBeCloseTo(9.5238 * 0.15 * 33, 4);
  });
  it('is 0 with no procs, and weaponDps is unchanged when procs exist', () => {
    const { ds } = withItem('upgrade_cheap_proc', { damage: makeFixture().items[0]!.damage, props: makeFixture().items[0]!.props }); // cost 500: below the investment threshold
    const bare = computeBuild(ds, build('hero_haze'));
    const withProc = computeBuild(ds, build('hero_haze', { items: ['upgrade_cheap_proc'] }));
    expect(withProc.summary.procDps).toBeGreaterThan(0);
    expect(bare.summary.procDps).toBe(0);
    expect(withProc.summary.weaponDps).toBe(bare.summary.weaponDps);
    expect(withProc.summary.weaponSustainedDps).toBe(bare.summary.weaponSustainedDps);
  });
});

describe('M16 reload_time_pct (E5), M17 heavy_melee_damage_pct (E6), M18 item_cooldown_pct (E4)', () => {
  it('reload_time_pct 30 cuts reload 2.35 s to 1.645 s in the sustained DPS only', () => {
    const { ds } = withItem('upgrade_reload', { modifiers: [mod('r', 'reload_time_pct', 30)] });
    const base = computeBuild(ds, build('hero_haze')).sources[0]!;
    const fast = computeBuild(ds, build('hero_haze', { items: ['upgrade_reload'] }));
    const w = fast.sources[0]!;
    const hit = base.perHit.final;
    expect(w.perSecond).toBeCloseTo(base.perSecond!, 9);
    expect(w.sustainedPerSecond).toBeCloseTo((25 * hit) / (25 / 9.5238 + 2.35 * 0.7), 6);
    expect(base.sustainedPerSecond).toBeCloseTo((25 * hit) / (25 / 9.5238 + 2.35), 6);
    expect(fast.stats.reload_time_pct.value).toBe(30);
  });
  it('heavy_melee_damage_pct adds to melee_damage_pct for heavy melee only (A23)', () => {
    const { ds } = withItem('upgrade_hm', { modifiers: [mod('m', 'melee_damage_pct', 10), mod('h', 'heavy_melee_damage_pct', 20)] });
    const r = computeBuild(ds, build('hero_haze', { items: ['upgrade_hm'] }));
    expect(r.sources.find((s) => s.id === 'melee.light')!.perHit.final).toBeCloseTo(50 * 1.1, 6);
    const heavy = r.sources.find((s) => s.id === 'melee.heavy')!;
    expect(heavy.perHit.final).toBeCloseTo(116 * 1.3, 6);
    expect(heavy.assumptions).toContain('A23');
    expect(r.sources.find((s) => s.id === 'melee.light')!.assumptions).not.toContain('A23');
  });
  it('item_cooldown_pct 25 cuts item cooldowns, skips charge-up items, leaves ability cooldowns', () => {
    const dmg = {
      kind: 'instant' as const, id: 'boom', label: 'Damage', damageType: 'spirit' as const, amount: { const: 100 }, hits: { const: 1 },
      condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
    };
    const { ds } = withItem('upgrade_cdr', { modifiers: [mod('c', 'item_cooldown_pct', 25)] });
    const add = (key: string, props: Props) => ds.items.push({ ...ds.items.at(-1)!, key, name: key, id: ds.items.length + 3000000000, modifiers: [], damage: [dmg], props } as Item);
    add('upgrade_active', { AbilityCooldown: P('AbilityCooldown', 20) });
    add('upgrade_chargeup', { AbilityCooldown: P('AbilityCooldown', 20), AbilityChargeUpTime: P('AbilityChargeUpTime', 2) });
    const r = computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'], items: ['upgrade_cdr', 'upgrade_active', 'upgrade_chargeup'] }));
    const active = r.sources.find((s) => s.id === 'upgrade_active.boom')!;
    expect(active.cooldownSeconds).toBeCloseTo(15, 9);
    expect(active.sustainedPerSecond).toBeCloseTo(100 / 15, 9);
    expect(r.sources.find((s) => s.id === 'upgrade_chargeup.boom')!.cooldownSeconds).toBeCloseTo(20, 9);
    expect(r.sources.find((s) => s.id === 'ability_sleep_dagger.hit')!.cooldownSeconds).toBeCloseTo(30, 9);
  });
});

describe('M19 ability filter (E3, E19)', () => {
  /** Sleep Dagger (slot 1, 65 + 2.2 SP) and a slot-4 ability (100 + 1.0 SP, cooldown 100). */
  function abilityDs(extra: { charges?: number } = {}) {
    const ds = makeFixture();
    const dagger = ds.abilities[0]!;
    if (extra.charges !== undefined) dagger.props.AbilityCharges = P('AbilityCharges', extra.charges);
    const ult = ds.abilities[3]!;
    ult.props = { Damage: P('Damage', 100, [{ type: 'spirit', coef: 1 }]), AbilityCooldown: P('AbilityCooldown', 100, [{ type: 'cooldown', coef: 1 }]) };
    ult.damage = [{
      kind: 'instant', id: 'hit', label: 'Damage', damageType: 'spirit', amount: { prop: 'Damage' }, hits: { const: 1 },
      condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
    }];
    ult.modelStatus = 'curated';
    return ds;
  }
  const withMods = (ds: Dataset, mods: Modifier[], conditions: ConditionDef[] = []) => {
    ds.items.push({ ...ds.items[2]!, key: 'upgrade_filter', name: 'Filter', id: 4000000000, modifiers: mods, conditions, damage: [], props: {} } as Item);
    return ds;
  };
  const run = (ds: Dataset, conditions: Record<string, number | boolean> = {}) => {
    const r = computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 0], items: ['upgrade_filter'], conditions }));
    return {
      r,
      dagger: r.sources.find((s) => s.id === 'ability_sleep_dagger.hit')!,
      ult: r.sources.find((s) => s.id === 'ability_bullet_flurry.hit')!,
    };
  };
  it('unfiltered +10 spirit power reaches every ability (behaviour unchanged)', () => {
    const { dagger, ult, r } = run(withMods(abilityDs(), [mod('sp', 'spirit_power', 10)]));
    expect(dagger.perHit.final).toBeCloseTo(65 + 22, 6);
    expect(ult.perHit.final).toBeCloseTo(110, 6);
    expect(r.stats.spirit_power.value).toBe(10);
  });
  it('ultimate filter: +10 spirit power reaches slot 4 only, not the global stat', () => {
    const { dagger, ult, r } = run(withMods(abilityDs(), [mod('sp', 'spirit_power', 10, { appliesTo: { kind: 'ultimate' } })]));
    expect(dagger.perHit.final).toBeCloseTo(65, 6);
    expect(ult.perHit.final).toBeCloseTo(110, 6);
    expect(r.stats.spirit_power.value).toBe(0);
  });
  it('ultimate filter on ability cooldown: only the ultimate cooldown shrinks (100 -> 50)', () => {
    const { dagger, ult } = run(withMods(abilityDs(), [mod('cd', 'ability_cooldown_pct', 50, { appliesTo: { kind: 'ultimate' } })]));
    expect(ult.cooldownSeconds).toBeCloseTo(50, 9);
    expect(dagger.cooldownSeconds).toBeCloseTo(30, 9);
  });
  it('slot_condition filter follows the ability_slot condition, default slot 1', () => {
    const cond: ConditionDef = { kind: 'ability_slot', id: 'item.upgrade_filter.slot', label: 'Imbued ability', default: 1 };
    const ds = () => withMods(abilityDs(), [mod('sp', 'spirit_power', 10, { appliesTo: { kind: 'slot_condition', condition: cond.id } })], [cond]);
    const byDefault = run(ds());
    expect(byDefault.dagger.perHit.final).toBeCloseTo(87, 6);
    expect(byDefault.ult.perHit.final).toBeCloseTo(100, 6);
    const slot4 = run(ds(), { [cond.id]: 4 });
    expect(slot4.dagger.perHit.final).toBeCloseTo(65, 6);
    expect(slot4.ult.perHit.final).toBeCloseTo(110, 6);
    expect(slot4.r.warnings.map((w) => w.code)).not.toContain('unknown_condition');
  });
  it('charged filter applies to abilities with AbilityCharges above 0 only', () => {
    const charged = run(withMods(abilityDs({ charges: 2 }), [mod('sp', 'spirit_power', 10, { appliesTo: { kind: 'charged' } })]));
    expect(charged.dagger.perHit.final).toBeCloseTo(87, 6);
    expect(charged.ult.perHit.final).toBeCloseTo(100, 6);
    const none = run(withMods(abilityDs(), [mod('sp', 'spirit_power', 10, { appliesTo: { kind: 'charged' } })]));
    expect(none.dagger.perHit.final).toBeCloseTo(65, 6);
  });
});

describe('M20 derived gates (E18)', () => {
  const gated = (requires: 'headshots' | 'spirit_damage') =>
    withItem('upgrade_gate', { modifiers: [mod('g', 'weapon_damage_pct', 10, { requires, scope: 'weapon' })] }).ds;
  it('headshots gate: off at headshot rate 0, on above', () => {
    const ds = gated('headshots');
    const at = (h: number) => computeBuild(ds, build('hero_haze', { items: ['upgrade_gate'], combat: { distanceMeters: 0, headshotRate: h } })).stats.weapon_damage_pct.value;
    expect(at(0)).toBe(0);
    expect(at(0.01)).toBe(10);
  });
  it('spirit_damage gate: needs an ability or item spirit source, by presence not magnitude', () => {
    const ds = gated('spirit_damage');
    // weapon_damage_pct also carries investment (Tesla's 3200 weapon souls = +9 in the fixture), so compare with and without the gate item
    const wdp = (gate: boolean, o: Parameters<typeof build>[1]) =>
      computeBuild(ds, build('hero_haze', { items: [...(gate ? ['upgrade_gate'] : []), ...(o?.items ?? [])], abilities: o?.abilities })).stats.weapon_damage_pct.value;
    const gain = (o: Parameters<typeof build>[1]) => wdp(true, o) - wdp(false, o);
    expect(gain({ abilities: ['locked', 'locked', 'locked', 'locked'] })).toBe(0);
    expect(gain({ abilities: [0, 'locked', 'locked', 'locked'] })).toBe(10); // Sleep Dagger, spirit
    expect(gain({ abilities: ['locked', 'locked', 'locked', 'locked'], items: ['upgrade_chain_lightning'] })).toBe(10); // Tesla spirit proc
  });
});

/* ───────── Task 12 additions (docs/mechanics.md M22-M32): damage-profile extensions ───────── */

/** Haze fixture with one synthetic item (cost 500: no investment), so the bullet is the bare 5.26 and the rate 9.5238/s. */
const HPS = 9.5238;
const BULLET = 5.26;
const common = {
  condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
  falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
};
const proc = (o: Record<string, unknown> = {}) => ({
  ...common, kind: 'on_hit_proc' as const, id: 'p', label: 'p', damageType: 'spirit' as const, trigger: 'bullet' as const,
  amount: { const: 100 }, procChancePct: null, cooldown: null, extraTargets: null, ...o,
}) as never;
const dotP = (o: Record<string, unknown> = {}) => ({
  ...common, kind: 'dot' as const, id: 'd', label: 'd', damageType: 'spirit' as const,
  dps: { const: 10 }, duration: { const: 5 }, tickInterval: null, ...o,
}) as never;
const run1 = (ds: Dataset, key: string, o: Parameters<typeof build>[1] = {}) =>
  computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'], items: [key], ...o }));
const src = (r: ReturnType<typeof computeBuild>, id: string) => r.sources.find((s) => s.id === id)!;
const enemyMod = (id: string, stat: Modifier['stat'], value: number, extra: Partial<Modifier> = {}) => mod(id, stat, value, { target: 'enemy', ...extra });

describe('M22 proc amount as a % of the triggering hit (E7)', () => {
  it('W-E7: 50% of the bullet after amps, before resist: 5.26 x 1.2 x 0.5 = 3.156, x 0.5 resist = 1.578', () => {
    // bullet 5.26; +20% additive amp -> 6.312 (after amps); the proc takes 50% = 3.156 and does not apply the amp again;
    // the target's 50% bullet resist then halves it: 1.578. Proc chance 25%: perSecond = 9.5238 x 0.25 x 1.578.
    const { ds } = withItem('upgrade_e7', {
      modifiers: [enemyMod('amp', 'amp_additive', 20)],
      damage: [proc({ damageType: 'bullet', amountPctOfHit: { const: 50 }, amount: { const: 0 }, procChancePct: { const: 25 }, falloff: true })],
    });
    const r = run1(ds, 'upgrade_e7', { target: { bulletResistPct: 50 } as never });
    const p = src(r, 'upgrade_e7.p');
    expect(p.perHit.afterAmps).toBeCloseTo(3.156, 9);
    expect(p.perHit.final).toBeCloseTo(1.578, 9);
    expect(p.perSecond).toBeCloseTo(HPS * 0.25 * 1.578, 6);
  });
  it('absent amountPctOfHit behaves as before (flat amount)', () => {
    const { ds } = withItem('upgrade_e7b', { damage: [proc({ amountPctOfHit: null })] });
    expect(src(run1(ds, 'upgrade_e7b'), 'upgrade_e7b.p').perHit.final).toBeCloseTo(100, 9);
  });
});

describe('M23 page_chain proc rate (E8)', () => {
  it('W-E8 Tesla: 9.5238 / floor(9.5238 x 0.2 + 1/0.15) = 9.5238 / floor(8.5714) = 9.5238 / 8', () => {
    const mk = (rateModel?: 'expected' | 'page_chain') => withItem('upgrade_e8', {
      damage: [proc({ amount: { const: 33 }, procChancePct: { const: 15 }, cooldown: { const: 0.2 }, ...(rateModel ? { rateModel } : {}) })],
    }).ds;
    const page = src(run1(mk('page_chain'), 'upgrade_e8'), 'upgrade_e8.p');
    expect(page.perSecond).toBeCloseTo((HPS / 8) * 33, 6);
    expect(page.assumptions).not.toContain('A11');
    // default and 'expected' stay on A11: min(9.5238 x 0.15, 1 / 0.2) = 1.42857
    for (const m of [undefined, 'expected'] as const) {
      const s = src(run1(mk(m), 'upgrade_e8'), 'upgrade_e8.p');
      expect(s.perSecond).toBeCloseTo(HPS * 0.15 * 33, 6);
      expect(s.assumptions).toContain('A11');
    }
  });
});

describe('M24 ramping DoT (E9)', () => {
  it('W-E9 Alchemical Fire at 10 SP totals 390.6 over 10 ticks', () => {
    // Data values (data/dataset.json, upgrade_thermal_detonator) at the item's own +10 SP:
    //   DPS 45 + 0.2 x 10 = 47, DPSIncrease 7 + 0.04 x 10 = 7.4, DPSMax 95 + 0.4 x 10 = 99, AbilityDuration 5, TickRate 0.5.
    // ticks = floor(5 / 0.5) = 10, the first on contact. Tick k deals min(47 + 7.4 k, 99) x 0.5:
    //   47, 54.4, 61.8, 69.2, 76.6, 84, 91.4, 98.8, 99, 99 -> sum 781.2 -> x 0.5 = 390.6.
    const sp = (key: string, base: number, coef: number) => P(key, base, [{ type: 'spirit', coef }]);
    const { ds } = withItem('upgrade_e9', {
      props: {
        AbilityCooldown: P('AbilityCooldown', 30), AbilityDuration: P('AbilityDuration', 5), TickRate: P('TickRate', 0.5),
        DPS: sp('DPS', 45, 0.2), DPSIncrease: sp('DPSIncrease', 7, 0.04), DPSMax: sp('DPSMax', 95, 0.4), SpiritPower: P('SpiritPower', 10),
      },
      modifiers: [{ ...mod('sp', 'spirit_power', 0), value: { prop: 'SpiritPower' } }],
      damage: [dotP({ dps: { prop: 'DPS' }, duration: { prop: 'AbilityDuration' }, tickInterval: { prop: 'TickRate' }, ramp: { increasePerTick: { prop: 'DPSIncrease' }, cap: { prop: 'DPSMax' } } })],
    });
    const r = run1(ds, 'upgrade_e9');
    expect(r.stats.spirit_power.value).toBe(10);
    const s = src(r, 'upgrade_e9.d');
    expect(s.perUse).toBeCloseTo(390.6, 6);
    expect(s.hitsPerUse).toBe(10);
    expect(s.sustainedPerSecond).toBeCloseTo(390.6 / 30, 6);
  });
  it('without a ramp the DoT is unchanged: 10 dps x 5 s', () => {
    const { ds } = withItem('upgrade_e9b', { props: { AbilityCooldown: P('AbilityCooldown', 30) }, damage: [dotP({ tickInterval: { const: 0.5 } })] });
    expect(src(run1(ds, 'upgrade_e9b'), 'upgrade_e9b.d').perUse).toBeCloseTo(50, 9);
  });
});

describe('M25 compounding current-health DoT (E10)', () => {
  const decay = (compounding?: boolean) => withItem('upgrade_e10', {
    props: { AbilityCooldown: P('AbilityCooldown', 40) },
    damage: [{
      ...common, kind: 'percent_health', id: 'rot', label: 'rot', damageType: 'spirit', percentPerSecond: { const: 2 }, of: 'current',
      duration: { const: 10 }, tickInterval: null, ...(compounding === undefined ? {} : { compounding }),
    } as never],
  }).ds;
  it('W-E10: total = health x (1 - 0.98^10) = 2500 x 0.182927 = 457.318; at 80% health base is 2000', () => {
    expect(src(run1(decay(true), 'upgrade_e10'), 'upgrade_e10.rot').perUse).toBeCloseTo(2500 * (1 - 0.98 ** 10), 6);
    const low = run1(decay(true), 'upgrade_e10', { target: { currentHealthPct: 80 } as never });
    expect(src(low, 'upgrade_e10.rot').perUse).toBeCloseTo(2000 * (1 - 0.98 ** 10), 6);
  });
  it('without the flag it is the linear rate x duration: 2% x 10 x 2500 = 500', () => {
    expect(src(run1(decay(), 'upgrade_e10'), 'upgrade_e10.rot').perUse).toBeCloseTo(500, 6);
  });
});

describe('M26 on_hit_proc onTrigger (E11)', () => {
  it('W-E11: a 0-damage proc that opens a 10 dps x 4 s wound: rate capped at 1/4 (A24) -> 10/s; wound counted once; combo + 40', () => {
    // chance null (always), cooldown 2 s: A11 rate = min(9.5238, 0.5) = 0.5; the wound lasts 4 s, so A24 caps triggers at 0.25/s.
    const { ds } = withItem('upgrade_e11', {
      damage: [proc({ amount: { const: 0 }, cooldown: { const: 2 }, onTrigger: ['wound'] }), dotP({ id: 'wound', duration: { const: 4 } })],
    });
    const r = run1(ds, 'upgrade_e11');
    expect(src(r, 'upgrade_e11.p').perSecond).toBeCloseTo(0.25 * 40, 6);
    expect(src(r, 'upgrade_e11.p').assumptions).toContain('A24');
    expect(r.summary.procDps).toBeCloseTo(10, 6);
    expect(r.summary.fullComboDamage).toBeCloseTo(65 + 40, 6); // Sleep Dagger + the wound
  });
});

describe('M27 ability-damage trigger with a threshold, once per cast (E12)', () => {
  /** Sleep Dagger (slot 1) hits 3 x 65; the slot-4 ability hits 100. Threshold on the proc's `minTriggerDamage`. */
  function trig(min: number, extra: Record<string, unknown> = {}, mods: Modifier[] = [], extraProps: Props = {}) {
    const ds = makeFixture();
    ds.abilities[0]!.damage = [{ ...(ds.abilities[0]!.damage[0] as object), hits: { const: 3 } } as never];
    const ult = ds.abilities[3]!;
    ult.props = { Damage: P('Damage', 100) };
    ult.damage = [{ ...common, kind: 'instant', id: 'hit', label: 'Damage', damageType: 'spirit', amount: { prop: 'Damage' }, hits: { const: 1 } } as never];
    ult.modelStatus = 'curated';
    ds.items.push({
      ...ds.items[2]!, key: 'upgrade_e12', name: 'e12', id: 4100000000, cost: 500, props: extraProps, conditions: [], modifiers: mods,
      damage: [proc({ trigger: 'ability_damage', amount: { const: 50 }, minTriggerDamage: { const: min }, ...extra })],
    } as unknown as Item);
    return ds;
  }
  const go = (ds: Dataset, abilities: [0 | 'locked', 0 | 'locked', 0 | 'locked', 0 | 'locked'] = [0, 'locked', 'locked', 0]) => computeBuild(ds, build('hero_haze', { abilities, items: ['upgrade_e12'] }));
  it('W-E12: a 3-hit cast of 65 per hit procs once (not 3x): combo = 195 + 100 + 50', () => {
    const r = go(trig(60), [0, 'locked', 'locked', 'locked']);
    expect(src(r, 'upgrade_e12.p').hitsPerUse).toBe(1);
    expect(r.summary.fullComboDamage).toBeCloseTo(195 + 50, 6);
  });
  it('the threshold is on one hit, not the cast total: 65 < 70 does not proc even though 195 > 70', () => {
    const r = go(trig(70), [0, 'locked', 'locked', 'locked']);
    expect(src(r, 'upgrade_e12.p').hitsPerUse).toBe(0);
    expect(r.summary.fullComboDamage).toBeCloseTo(195, 6);
  });
  it('additive amps count toward the threshold: 65 x 1.2 = 78 >= 70', () => {
    const r = go(trig(70, {}, [enemyMod('amp', 'amp_additive', 20)]), [0, 'locked', 'locked', 'locked']);
    expect(src(r, 'upgrade_e12.p').hitsPerUse).toBe(1);
  });
  it('each qualifying ability cast procs, unless the proc has a cooldown or the item a charge-up (one per combo)', () => {
    expect(src(go(trig(60)), 'upgrade_e12.p').hitsPerUse).toBe(2); // dagger and ultimate both qualify
    expect(go(trig(60)).summary.fullComboDamage).toBeCloseTo(195 + 100 + 2 * 50, 6);
    expect(src(go(trig(60, { cooldown: { const: 8 } })), 'upgrade_e12.p').hitsPerUse).toBe(1);
    expect(src(go(trig(60, {}, [], { AbilityChargeUpTime: P('AbilityChargeUpTime', 2) })), 'upgrade_e12.p').hitsPerUse).toBe(1);
    expect(src(go(trig(80)), 'upgrade_e12.p').hitsPerUse).toBe(1); // only the 100 hit clears 80
  });
});

describe('M28 ignoresResist / ignoresAmps (E13, E21)', () => {
  it('W-E13: 100 spirit vs 20% resist and +50% additive amp: 120 normally, 150 ignoring resist, 80 ignoring amps, 100 both', () => {
    const at = (flags: Record<string, boolean>) => {
      const { ds } = withItem('upgrade_e13', {
        modifiers: [enemyMod('amp', 'amp_additive', 50)],
        damage: [{ ...common, kind: 'instant', id: 'h', label: 'h', damageType: 'spirit', amount: { const: 100 }, hits: { const: 1 }, ...flags } as never],
      });
      return src(run1(ds, 'upgrade_e13', { target: { spiritResistPct: 20 } as never }), 'upgrade_e13.h').perHit.final;
    };
    expect(at({})).toBeCloseTo(120, 9);
    expect(at({ ignoresResist: true })).toBeCloseTo(150, 9);
    expect(at({ ignoresAmps: true })).toBeCloseTo(80, 9);
    expect(at({ ignoresResist: true, ignoresAmps: true })).toBeCloseTo(100, 9);
  });
});

describe('M29 item durations scale with ability_duration_pct (E16)', () => {
  it('W-E16: a 5 s, 10 dps item DoT with +40% duration lasts 7 s -> 70; a 1.4 s pulse goes from floor(5/1.4) = 3 to floor(7/1.4) = 5 pulses', () => {
    const mk = (pct: number) => withItem('upgrade_e16', {
      props: { AbilityDuration: P('AbilityDuration', 5), AbilityCooldown: P('AbilityCooldown', 20) },
      modifiers: pct === 0 ? [] : [mod('dur', 'ability_duration_pct', pct)],
      damage: [
        dotP({ duration: { prop: 'AbilityDuration' } }),
        { ...common, kind: 'pulse', id: 'pl', label: 'pl', damageType: 'spirit', perPulse: { const: 10 }, interval: { const: 1.4 }, duration: { prop: 'AbilityDuration' } } as never,
      ],
    }).ds;
    const base = run1(mk(0), 'upgrade_e16');
    expect(src(base, 'upgrade_e16.d').perUse).toBeCloseTo(50, 9);
    expect(src(base, 'upgrade_e16.pl').hitsPerUse).toBe(3); // floor(5 / 1.4)
    const long = run1(mk(40), 'upgrade_e16');
    expect(src(long, 'upgrade_e16.d').durationSeconds).toBeCloseTo(7, 9);
    expect(src(long, 'upgrade_e16.d').perUse).toBeCloseTo(70, 9);
    expect(src(long, 'upgrade_e16.pl').hitsPerUse).toBe(5); // floor(7 / 1.4) = 5 (with the epsilon guard)
  });
  it('abilities still scale once (A14): an item with a duration-scaled prop is not scaled twice', () => {
    const p = { ...P('AbilityDuration', 5), value: { base: 5, scales: [{ type: 'duration' as const, coef: 1, multiply: false }] } };
    const { ds } = withItem('upgrade_e16b', {
      props: { AbilityDuration: p as never },
      modifiers: [mod('dur', 'ability_duration_pct', 40)],
      damage: [dotP({ duration: { prop: 'AbilityDuration' } })],
    });
    expect(src(run1(ds, 'upgrade_e16b'), 'upgrade_e16b.d').durationSeconds).toBeCloseTo(7, 9);
  });
});

describe('M30 periodic pulse with no duration (E17)', () => {
  it('W-E17 Torment Pulse: 50 per pulse every 1.4 s -> perSecond = sustained = 35.714; one pulse per use', () => {
    const { ds } = withItem('upgrade_e17', {
      props: { AbilityCooldown: P('AbilityCooldown', 1.4) },
      damage: [{ ...common, kind: 'pulse', id: 'pl', label: 'pl', damageType: 'spirit', perPulse: { const: 50 }, interval: { const: 1.4 }, duration: null } as never],
    });
    const s = src(run1(ds, 'upgrade_e17'), 'upgrade_e17.pl');
    expect(s.perSecond).toBeCloseTo(50 / 1.4, 9);
    expect(s.sustainedPerSecond).toBeCloseTo(50 / 1.4, 9);
    expect(s.perUse).toBeCloseTo(50, 9);
    expect(s.hitsPerUse).toBe(1);
    expect(s.durationSeconds).toBeNull();
  });
});

describe('M31 combo second cast (E20)', () => {
  /** Sleep Dagger (slot 1, 65, charges 2 in the charged case) and a slot-4 ability (100); a Refresher-style toggle item, cooldown 200. */
  function refresher(filter?: Modifier['appliesTo'], conds: ConditionDef[] = [], charges = 0) {
    const ds = makeFixture();
    if (charges) ds.abilities[0]!.props.AbilityCharges = P('AbilityCharges', charges);
    const ult = ds.abilities[3]!;
    ult.props = { Damage: P('Damage', 100) };
    ult.damage = [{ ...common, kind: 'instant', id: 'hit', label: 'Damage', damageType: 'spirit', amount: { prop: 'Damage' }, hits: { const: 1 } } as never];
    ult.modelStatus = 'curated';
    const toggle: ConditionDef = { kind: 'toggle', id: 'item.upgrade_e20.on', label: 'Used in combo', default: false };
    ds.items.push({
      ...ds.items[2]!, key: 'upgrade_e20', name: 'Refresher', id: 4200000000, cost: 500, props: { AbilityCooldown: P('AbilityCooldown', 200) },
      conditions: [toggle, ...conds], damage: [],
      modifiers: [mod('x', 'ability_charges', 0, { condition: toggle.id, extraCast: true, ...(filter ? { appliesTo: filter } : {}) })],
    } as unknown as Item);
    return ds;
  }
  const go = (ds: Dataset, on: boolean, conditions: Record<string, number | boolean> = {}) =>
    computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 0], items: ['upgrade_e20'], conditions: { 'item.upgrade_e20.on': on, ...conditions } }));
  it('W-E20 off by default: combo 65 + 100 = 165, no extra row', () => {
    const r = go(refresher(), false);
    expect(r.summary.fullComboDamage).toBeCloseTo(165, 9);
    expect(r.sources.find((s) => s.id === 'upgrade_e20.extra_cast')).toBeUndefined();
  });
  it('W-E20 on, no filter: every ability twice = 330; sustained adds 165 / 200 = 0.825', () => {
    const r = go(refresher(), true);
    expect(r.summary.fullComboDamage).toBeCloseTo(330, 9);
    const x = src(r, 'upgrade_e20.extra_cast');
    expect(x.perUse).toBeCloseTo(165, 9);
    expect(x.sustainedPerSecond).toBeCloseTo(165 / 200, 9);
    expect(x.cooldownSeconds).toBeCloseTo(200, 9);
  });
  it('slot filter (Echo Shard): only slot 4 recast = 165 + 100', () => {
    const slot: ConditionDef = { kind: 'ability_slot', id: 'item.upgrade_e20.slot', label: 'Imbued', default: 1 };
    const ds = refresher({ kind: 'slot_condition', condition: slot.id }, [slot]);
    expect(go(ds, true, { [slot.id]: 4 }).summary.fullComboDamage).toBeCloseTo(265, 9);
    expect(go(ds, true).summary.fullComboDamage).toBeCloseTo(230, 9); // default slot 1: Sleep Dagger recast
  });
  it('charged filter (Recharging Rush): only abilities with charges recast', () => {
    const ds = refresher({ kind: 'charged' }, [], 2);
    // Sleep Dagger has 2 charges: cast twice in the combo (M53) and recast once by the item: 2 × 65 + 100 + 65 = 295
    expect(go(ds, true).summary.fullComboDamage).toBeCloseTo(295, 9);
    expect(go(refresher({ kind: 'charged' }), true).summary.fullComboDamage).toBeCloseTo(165, 9); // none have charges: no extra
  });
});

describe('M32 Armor Piercer (E22)', () => {
  it('W-E22: chance 60%, resist 50%, shreds 20 and 25: normal x0.9, proc x1.45 -> 0.4 x 0.9 + 0.6 x 1.45 = 1.23', () => {
    // normal: shred 1 - 0.8 x 0.75 = 40%, taken = 1 - (50 - 40)/100 = 0.9.
    // proc: effective resist = -(20 + 25) = -45%, taken = 1.45 (positive resist ignored, shred added, not multiplied).
    const at = (chance: number | null) => withItem('upgrade_e22', {
      modifiers: [
        enemyMod('s1', 'bullet_resist_shred', 20), enemyMod('s2', 'bullet_resist_shred', 25),
        ...(chance === null ? [] : [mod('ap', 'bullet_resist_shred', 0, { resistIgnoreChance: { const: chance } })]),
      ],
    }).ds;
    const input = { target: { bulletResistPct: 50 } as never };
    const w = (chance: number | null) => src(run1(at(chance), 'upgrade_e22', input), 'weapon');
    expect(w(null).perHit.final).toBeCloseTo(BULLET * 0.9, 9);
    expect(w(60).perHit.final).toBeCloseTo(BULLET * 1.23, 9);
    expect(w(60).assumptions).toContain('A27');
    expect(w(60).approximate).toBe(true);
    expect(w(0).perHit.final).toBeCloseTo(BULLET * 0.9, 9);
  });
});

/* ───────── Task 12 review fixes ───────── */

describe('review fixes (Task 12)', () => {
  it('I1: extraTargetsOnly leaves procDps, perUse and the combo alone; bounces sit in extraTargets', () => {
    // 65% of the 5.26 bullet = 3.419 per bounce, 2 bounces; the main target takes nothing.
    const { ds } = withItem('upgrade_ric', {
      damage: [proc({ damageType: 'bullet', amountPctOfHit: { const: 65 }, amount: { const: 0 }, extraTargets: { const: 2 }, extraTargetsOnly: true })],
    });
    const r = run1(ds, 'upgrade_ric');
    const bare = run1(withItem('upgrade_none', {}).ds, 'upgrade_none');
    const s = src(r, 'upgrade_ric.p');
    expect(s.perHit.final).toBe(0);
    expect(s.perUse).toBe(0);
    expect(s.perSecond).toBe(0);
    expect(s.extraTargets!.count).toBe(2);
    expect(s.extraTargets!.perTarget).toBeCloseTo(BULLET * 0.65, 9);
    expect(r.summary.procDps).toBe(0);
    expect(r.summary.fullComboDamage).toBe(bare.summary.fullComboDamage);
  });
  it('I2: compounding puts the mitigation factor inside the exponent: p 1.95%/s, T 12, 30% resist -> 0.15205 x H', () => {
    // f = 0.7; 1 - (1 - 0.7 x 0.0195)^12 = 1 - 0.98635^12 = 0.15205; H = 2500 -> 380.1 (not 0.7 x 2500 x (1 - 0.9805^12) = 0.7 x 0.2113 x 2500).
    const ds = withItem('upgrade_e10r', {
      props: { AbilityCooldown: P('AbilityCooldown', 40) },
      damage: [{ ...common, kind: 'percent_health', id: 'rot', label: 'rot', damageType: 'spirit', percentPerSecond: { const: 1.95 }, of: 'current', duration: { const: 12 }, tickInterval: null, compounding: true } as never],
    }).ds;
    const r = run1(ds, 'upgrade_e10r', { target: { spiritResistPct: 30 } as never });
    const s = src(r, 'upgrade_e10r.rot');
    expect(s.perUse).toBeCloseTo(2500 * (1 - (1 - 0.7 * 0.0195) ** 12), 9);
    expect(s.perUse! / 2500).toBeCloseTo(0.1521, 3);
    expect(s.trace.at(-1)!.result).toBeCloseTo(s.perUse!, 9);
  });
  it('M1: compounding with no whole tick (interval longer than duration) gives a finite perSecond', () => {
    const ds = withItem('upgrade_e10z', {
      damage: [{ ...common, kind: 'percent_health', id: 'rot', label: 'rot', damageType: 'spirit', percentPerSecond: { const: 2 }, of: 'current', duration: { const: 5 }, tickInterval: { const: 10 }, compounding: true } as never],
    }).ds;
    const s = src(run1(ds, 'upgrade_e10z'), 'upgrade_e10z.rot');
    expect(Number.isFinite(s.perSecond!)).toBe(true);
    expect(s.perUse).toBe(0);
  });
  it('I3: a proc owned by an item with an ability_slot condition triggers on the imbued ability\'s hit', () => {
    const slot: ConditionDef = { kind: 'ability_slot', id: 'item.upgrade_rev.slot', label: 'Imbued', default: 1 };
    const mk = () => {
      const ds = makeFixture();
      const ult = ds.abilities[3]!;
      ult.props = { Damage: P('Damage', 100) };
      ult.damage = [{ ...common, kind: 'instant', id: 'hit', label: 'Damage', damageType: 'spirit', amount: { prop: 'Damage' }, hits: { const: 1 } } as never];
      ult.modelStatus = 'curated';
      ds.items.push({
        ...ds.items[2]!, key: 'upgrade_rev', name: 'rev', id: 4300000000, cost: 500, props: {}, conditions: [slot], modifiers: [],
        damage: [proc({ trigger: 'ability_damage', amountPctOfHit: { const: 50 }, amount: { const: 0 } })],
      } as unknown as Item);
      return ds;
    };
    const at = (conds: Record<string, number>) => src(computeBuild(mk(), build('hero_haze', { abilities: [0, 'locked', 'locked', 0], items: ['upgrade_rev'], conditions: conds })), 'upgrade_rev.p').perHit.final;
    expect(at({ [slot.id]: 4 })).toBeCloseTo(50, 9); // 50% of the ultimate's 100
    expect(at({})).toBeCloseTo(32.5, 9); // default slot 1: 50% of Sleep Dagger's 65
  });
  it('M5: amountPctOf base_bullet is a % of the base bullet, not of the weapon-% bullet, and amps still apply', () => {
    // weapon damage +50% leaves the base at 5.26; 200% = 10.52; +20% additive amp -> 12.624.
    const { ds } = withItem('upgrade_mm', {
      modifiers: [mod('w', 'weapon_damage_pct', 50, { scope: 'weapon' }), enemyMod('amp', 'amp_additive', 20)],
      damage: [proc({ damageType: 'spirit', amountPctOfHit: { const: 200 }, amountPctOf: 'base_bullet', amount: { const: 0 } })],
    });
    const r = run1(ds, 'upgrade_mm');
    expect(src(r, 'weapon').perHit.final).toBeCloseTo(BULLET * 1.5 * 1.2, 9);
    expect(src(r, 'upgrade_mm.p').perHit.final).toBeCloseTo(BULLET * 2 * 1.2, 9);
  });
  it('M7: no extra_cast row when every matching ability is locked', () => {
    const { ds } = withItem('upgrade_e20z', {
      conditions: [{ kind: 'toggle', id: 'item.upgrade_e20z.on', label: 'x', default: true }],
      modifiers: [mod('x', 'ability_charges', 0, { condition: 'item.upgrade_e20z.on', extraCast: true })],
    });
    const r = run1(ds, 'upgrade_e20z', { abilities: ['locked', 'locked', 'locked', 'locked'] });
    expect(r.sources.find((x) => x.id === 'upgrade_e20z.extra_cast')).toBeUndefined();
    expect(r.summary.fullComboDamage).toBe(0);
  });
  it('M2: the ramp trace ends on perUse after mitigation (spirit resist 50%)', () => {
    const { ds } = withItem('upgrade_e9m', {
      props: { AbilityCooldown: P('AbilityCooldown', 30) },
      damage: [dotP({ duration: { const: 5 }, tickInterval: { const: 0.5 }, dps: { const: 40 }, ramp: { increasePerTick: { const: 10 }, cap: { const: 60 } } })],
    });
    const s = src(run1(ds, 'upgrade_e9m', { target: { spiritResistPct: 50 } as never }), 'upgrade_e9m.d');
    // 10 ticks: 40, 50, then 60 x 8 = 570 dps-sum x 0.5 = 285, x 0.5 resist = 142.5
    expect(s.perUse).toBeCloseTo(142.5, 9);
    expect(s.trace.at(-1)!.result).toBeCloseTo(142.5, 9);
  });
});

describe('Task 13: item actives in the combo, honest assumptions', () => {
  const instantP = (o: Record<string, unknown> = {}) => ({
    ...common, kind: 'instant' as const, id: 'i', label: 'i', damageType: 'spirit' as const,
    amount: { const: 80 }, hits: { const: 1 }, ...o,
  }) as never;
  const baseCombo = (ds: Dataset) => computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] })).summary.fullComboDamage;

  it('(a) an instant active and a dot each add their perUse to fullComboDamage once', () => {
    const { ds } = withItem('upgrade_t13a', { damage: [instantP(), dotP()] });
    const r = run1(ds, 'upgrade_t13a');
    expect(src(r, 'upgrade_t13a.i').perUse).toBeCloseTo(80, 9);
    expect(src(r, 'upgrade_t13a.d').perUse).toBeCloseTo(50, 9);
    expect(r.summary.fullComboDamage).toBeCloseTo(baseCombo(ds) + 130, 6);
  });
  it('(a) a passive no-duration pulse adds one pulse; a percent_health row adds its perUse', () => {
    const { ds } = withItem('upgrade_t13b', {
      damage: [
        { ...common, kind: 'pulse', id: 'pl', label: 'pl', damageType: 'spirit', perPulse: { const: 50 }, interval: { const: 1.4 }, duration: null } as never,
        { ...common, kind: 'percent_health', id: 'ph', label: 'ph', damageType: 'spirit', percentPerSecond: { const: 1 }, of: 'max', duration: { const: 4 }, tickInterval: null } as never,
      ],
    });
    const r = run1(ds, 'upgrade_t13b');
    expect(r.summary.fullComboDamage).toBeCloseTo(baseCombo(ds) + 50 + (src(r, 'upgrade_t13b.ph').perUse ?? 0), 6);
  });
  it('(a) a build-up counts nothing, and its onTrigger row is not added to the combo', () => {
    const { ds } = withItem('upgrade_t13c', {
      damage: [
        { ...common, kind: 'build_up', id: 'meter', label: 'meter', perHitPct: { const: 20 }, trigger: 'bullet', onTrigger: 'boom' } as never,
        instantP({ id: 'boom' }),
      ],
    });
    expect(run1(ds, 'upgrade_t13c').summary.fullComboDamage).toBeCloseTo(baseCombo(ds), 6);
  });
  it('(a) a proc onTrigger row is counted once (M26), not again as an instant', () => {
    const { ds } = withItem('upgrade_t13d', { damage: [proc({ onTrigger: ['n'] }), instantP({ id: 'n' })] });
    const r = run1(ds, 'upgrade_t13d');
    expect(r.summary.fullComboDamage).toBeCloseTo(baseCombo(ds) + 100 + 80, 6);
  });
  it('(b) a max-health percent_health profile without A2 in its list reports no A2', () => {
    const { ds } = withItem('upgrade_t13e', {
      damage: [{ ...common, kind: 'percent_health', id: 'ph', label: 'ph', damageType: 'spirit', percentPerSecond: { const: 1 }, of: 'max', duration: { const: 4 }, tickInterval: null } as never],
    });
    expect(src(run1(ds, 'upgrade_t13e'), 'upgrade_t13e.ph').assumptions).not.toContain('A2');
  });
  it('(c) an enemy amp carrying A22 taints spirit rows of its scope only, and filtered amps only their ability', () => {
    const { ds } = withItem('upgrade_t13f', {
      modifiers: [enemyMod('amp', 'amp_additive', 10, { scope: 'spirit', assumptions: ['A22'] })],
    });
    const r = run1(ds, 'upgrade_t13f');
    const dagger = r.sources.find((s) => s.origin.kind === 'ability')!;
    expect(dagger.assumptions).toContain('A22');
    expect(dagger.approximate).toBe(true);
    const weapon = r.sources[0]!;
    expect(weapon.assumptions).not.toContain('A22');
    // no amp item: no A22 anywhere
    expect(computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] })).sources.some((s) => s.assumptions.includes('A22'))).toBe(false);
  });
  it('(c) a self spirit_power modifier (scope all, A7) marks spirit-scaled ability rows, not light melee', () => {
    const { ds } = withItem('upgrade_t13g', { modifiers: [mod('sp', 'spirit_power', 10, { assumptions: ['A7'], approximate: true })] });
    const r = run1(ds, 'upgrade_t13g');
    const dagger = r.sources.find((s) => s.origin.kind === 'ability')!;
    expect(dagger.assumptions).toContain('A7');
    expect(dagger.approximate).toBe(true);
    // the weapon and heavy melee are marked only when the hero has spirit scaling on them (A8); light melee never
    for (const s of r.sources.filter((x) => x.origin.kind === 'melee_light')) {
      expect(s.assumptions).not.toContain('A7');
    }
  });
  it('(c) a max_health modifier with an assumption marks no damage row', () => {
    const { ds } = withItem('upgrade_t13h', { modifiers: [mod('hp', 'max_health', 100, { assumptions: ['A7'], approximate: true })] });
    expect(run1(ds, 'upgrade_t13h').sources.some((s) => s.assumptions.includes('A7'))).toBe(false);
  });
  it('(c) a weapon stat marks the weapon row only', () => {
    const { ds } = withItem('upgrade_t13i', { modifiers: [mod('fr', 'fire_rate_pct', 10, { assumptions: ['A8'] })] });
    const r = run1(ds, 'upgrade_t13i');
    expect(r.sources[0]!.assumptions).toContain('A8');
    expect(r.sources.find((s) => s.origin.kind === 'ability')!.assumptions).not.toContain('A8');
  });
  it('(c) a cooldown modifier lists its assumption on rows with a cooldown without setting approximate', () => {
    const { ds } = withItem('upgrade_t13j', { modifiers: [mod('cd', 'ability_cooldown_pct', 10, { assumptions: ['A22'], approximate: true })] });
    const r = run1(ds, 'upgrade_t13j');
    const dagger = r.sources.find((s) => s.origin.kind === 'ability')!;
    const plain = computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] })).sources.find((s) => s.origin.kind === 'ability')!;
    expect(dagger.cooldownSeconds).not.toBeNull();
    expect(dagger.assumptions).toContain('A22');
    expect(dagger.approximate).toBe(plain.approximate);
    expect(r.sources[0]!.assumptions).not.toContain('A22');
  });
  const spProp = (base: number) => ({ ...P('Amt', base), value: { base, scales: [{ type: 'spirit' as const, coef: 1, multiply: false }] } }) as never;
  const spMod = mod('sp', 'spirit_power', 10, { assumptions: ['A7'], approximate: true });
  it('(c, round 2) a spirit_power modifier marks a bullet-type item row whose amount has a spirit scale, not a spirit row without one', () => {
    const { ds } = withItem('upgrade_t13k', {
      props: { Amt: spProp(20) },
      modifiers: [spMod],
      damage: [
        instantP({ id: 'b', damageType: 'bullet', amount: { prop: 'Amt' } }),
        instantP({ id: 'flat', damageType: 'spirit', amount: { const: 30 } }),
      ],
    });
    const r = run1(ds, 'upgrade_t13k');
    expect(src(r, 'upgrade_t13k.b').assumptions).toContain('A7');
    expect(src(r, 'upgrade_t13k.b').approximate).toBe(true);
    expect(src(r, 'upgrade_t13k.flat').assumptions).not.toContain('A7');
    expect(src(r, 'upgrade_t13k.flat').approximate).toBe(false);
  });
  it('(c, round 2) the heavy-melee row is marked by a spirit_power modifier only when heavyMelee spirit scaling is non-zero', () => {
    const { ds } = withItem('upgrade_t13l', { modifiers: [spMod] });
    const off = run1(ds, 'upgrade_t13l');
    expect(src(off, 'melee.heavy').assumptions).not.toContain('A7');
    ds.heroes.find((h) => h.key === 'hero_haze')!.spiritScaling.heavyMelee = 0.5;
    const on = run1(ds, 'upgrade_t13l');
    expect(src(on, 'melee.heavy').assumptions).toContain('A7');
    expect(src(on, 'melee.light').assumptions).not.toContain('A7');
  });
  it('(c, round 2) a duration modifier marks an item DoT, not an instant row', () => {
    const { ds } = withItem('upgrade_t13m', {
      modifiers: [mod('dur', 'ability_duration_pct', 10, { assumptions: ['A14'], approximate: true })],
      damage: [instantP(), dotP()],
    });
    const r = run1(ds, 'upgrade_t13m');
    expect(src(r, 'upgrade_t13m.d').assumptions).toContain('A14');
    expect(src(r, 'upgrade_t13m.i').assumptions).not.toContain('A14');
    expect(src(r, 'upgrade_t13m.i').approximate).toBe(false);
  });
  it('(c, round 2) a duration-scaled ability prop is marked by a duration modifier, a row with none is not', () => {
    const ds = makeFixture();
    ds.abilities[0]!.props.Dur = { ...P('Dur', 4), value: { base: 4, scales: [{ type: 'duration' as const, coef: 1, multiply: false }] } } as never;
    ds.abilities[0]!.damage = [
      dotP({ id: 'dd', duration: { prop: 'Dur' } }),
      instantP({ id: 'ii' }),
    ] as never;
    ds.items.push({ ...withItem('upgrade_t13n', { modifiers: [mod('dur', 'ability_duration_pct', 10, { assumptions: ['A14'], approximate: true })] }).ds.items.at(-1)! });
    const r = run1(ds, 'upgrade_t13n');
    const k = ds.abilities[0]!.key;
    expect(src(r, `${k}.dd`).assumptions).toContain('A14');
    expect(src(r, `${k}.ii`).assumptions).not.toContain('A14');
  });
  it('(c, round 2) an item_cooldown_pct modifier lists its assumption on item rows with a cooldown, not approximate, not on ability rows', () => {
    const { ds } = withItem('upgrade_t13o', {
      props: { AbilityCooldown: P('AbilityCooldown', 30) },
      modifiers: [mod('icd', 'item_cooldown_pct', 10, { assumptions: ['A22'], approximate: true })],
      damage: [instantP()],
    });
    const r = run1(ds, 'upgrade_t13o');
    expect(src(r, 'upgrade_t13o.i').assumptions).toContain('A22');
    expect(src(r, 'upgrade_t13o.i').approximate).toBe(false);
    expect(r.sources.find((x) => x.origin.kind === 'ability')!.assumptions).not.toContain('A22');
  });
});

/* ───────── Task 14: curation follow-ups (docs/mechanics.md M1 note, M19 note, M33-M35, M23 note) ───────── */

describe('Task 14.1 ValueRef negate', () => {
  it('resolveValue returns the negated value, scaling included: −(−10 + 1 × 4 SP) = 6', () => {
    expect(resolveValue(owner({ P: prop(-10, 1) }), { prop: 'P', negate: true }, ctx(4)).value).toBeCloseTo(6, 9);
    expect(resolveValue(owner({ P: prop(-10, 1) }), { prop: 'P' }, ctx(4)).value).toBeCloseTo(-6, 9);
  });
  it('a negated prop feeds a stat: −10 per stack × 3 stacks gives reload_time_pct 30', () => {
    const cond: ConditionDef = { kind: 'stacks', id: 'item.upgrade_neg.stacks', label: 's', max: { const: 6 }, default: 3 };
    const m = { ...mod('r', 'reload_time_pct', 0, { condition: cond.id }), value: { prop: 'Neg', negate: true } } as Modifier;
    const { ds } = withItem('upgrade_neg', { props: { Neg: P('Neg', -10) }, conditions: [cond], modifiers: [m] });
    const r = run1(ds, 'upgrade_neg');
    expect(r.stats.reload_time_pct.value).toBe(30);
    // the unnegated ref would shorten nothing: it lengthens the reload by 30%
    const raw = { ...m, value: { prop: 'Neg' } } as Modifier;
    const { ds: ds2 } = withItem('upgrade_neg', { props: { Neg: P('Neg', -10) }, conditions: [cond], modifiers: [raw] });
    expect(run1(ds2, 'upgrade_neg').stats.reload_time_pct.value).toBe(-30);
  });
});

describe('Task 14.2 appliesTo not_ultimate and ability_slot allowUltimate', () => {
  /** Sleep Dagger (slot 1, 65) and a slot-4 ability (100 + 1.0 SP, cooldown 100). */
  function two() {
    const ds = makeFixture();
    const ult = ds.abilities[3]!;
    ult.props = { Damage: P('Damage', 100, [{ type: 'spirit', coef: 1 }]), AbilityCooldown: P('AbilityCooldown', 100) };
    ult.damage = [{ ...common, kind: 'instant', id: 'hit', label: 'Damage', damageType: 'spirit', amount: { prop: 'Damage' }, hits: { const: 1 } } as never];
    ult.modelStatus = 'curated';
    return ds;
  }
  const add = (ds: Dataset, mods: Modifier[], conditions: ConditionDef[] = []) => {
    ds.items.push({ ...ds.items[2]!, key: 'upgrade_nu', name: 'nu', id: 4300000000, modifiers: mods, conditions, damage: [], props: {} } as Item);
    return ds;
  };
  const go = (ds: Dataset, conditions: Record<string, number | boolean> = {}) => {
    const r = computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 0], items: ['upgrade_nu'], conditions }));
    return { r, dagger: src(r, 'ability_sleep_dagger.hit'), ult: src(r, 'ability_bullet_flurry.hit') };
  };
  it('not_ultimate: +10 spirit power reaches slot 1 (65 + 2.2 x 10 = 87) and not slot 4 (stays 100), not the global stat', () => {
    const { r, dagger, ult } = go(add(two(), [mod('sp', 'spirit_power', 10, { appliesTo: { kind: 'not_ultimate' } })]));
    expect(dagger.perHit.final).toBeCloseTo(87, 6);
    expect(ult.perHit.final).toBeCloseTo(100, 6);
    expect(r.stats.spirit_power.value).toBe(0);
  });
  it('an ability_slot with allowUltimate: false ignores a value of 4 and falls back to its default', () => {
    const cond: ConditionDef = { kind: 'ability_slot', id: 'item.upgrade_nu.slot', label: 'slot', default: 1, allowUltimate: false };
    const m = mod('sp', 'spirit_power', 10, { appliesTo: { kind: 'slot_condition', condition: cond.id } });
    const ds = () => add(two(), [m], [cond]);
    expect(go(ds(), { [cond.id]: 4 }).dagger.perHit.final).toBeCloseTo(87, 6); // 4 is refused: slot 1
    expect(go(ds(), { [cond.id]: 4 }).ult.perHit.final).toBeCloseTo(100, 6);
    expect(go(ds(), { [cond.id]: 2 }).dagger.perHit.final).toBeCloseTo(65, 6); // slot 2 is locked: no match
    // without the flag slot 4 still works (existing behaviour)
    const open: ConditionDef = { kind: 'ability_slot', id: cond.id, label: 'slot', default: 1 };
    const ds2 = add(two(), [{ ...m, appliesTo: { kind: 'slot_condition', condition: open.id } }], [open]);
    expect(go(ds2, { [open.id]: 4 }).ult.perHit.final).toBeCloseTo(110, 6);
  });
});

describe('Task 14.3 magazineLimited (M35)', () => {
  const lim = (o: Record<string, unknown> = {}) => proc({ amount: { const: 10 }, magazineLimited: true, ...o });
  it('W-M35: 25 bullets x 10 / cooldown 20 s = 12.5 sustained; perSecond stays per bullet (9.5238 x 10); procDps is the firing figure, procSustainedDps the sustained one', () => {
    const { ds } = withItem('upgrade_mag', { props: { AbilityCooldown: P('AbilityCooldown', 20) }, damage: [lim()] });
    const r = run1(ds, 'upgrade_mag');
    const s = src(r, 'upgrade_mag.p');
    expect(s.perSecond).toBeCloseTo(HPS * 10, 6);
    expect(s.hitsPerUse).toBe(25);
    expect(s.perUse).toBeCloseTo(250, 9);
    expect(s.sustainedPerSecond).toBeCloseTo(12.5, 9);
    expect(r.summary.procDps).toBeCloseTo(HPS * 10, 6);
    expect(r.summary.procSustainedDps).toBeCloseTo(12.5, 9);
  });
  it('the magazine is the clip after clip modifiers (+5 flat = 30 -> 15) and the chance scales it (40% -> 25 x 0.4 x 10 / 20 = 5)', () => {
    const mk = (mods: Modifier[], o: Record<string, unknown> = {}) =>
      withItem('upgrade_mag2', { props: { AbilityCooldown: P('AbilityCooldown', 20) }, modifiers: mods, damage: [lim(o)] }).ds;
    expect(src(run1(mk([mod('c', 'clip_size_flat', 5)]), 'upgrade_mag2'), 'upgrade_mag2.p').sustainedPerSecond).toBeCloseTo(15, 9);
    expect(src(run1(mk([], { procChancePct: { const: 40 } }), 'upgrade_mag2'), 'upgrade_mag2.p').sustainedPerSecond).toBeCloseTo(5, 9);
  });
  it('a charge-up item (no AbilityCooldown) divides by AbilityChargeUpTime: 25 x 10 / 10 = 25', () => {
    const { ds } = withItem('upgrade_mag3', { props: { AbilityChargeUpTime: P('AbilityChargeUpTime', 10) }, damage: [lim()] });
    expect(src(run1(ds, 'upgrade_mag3'), 'upgrade_mag3.p').sustainedPerSecond).toBeCloseTo(25, 9);
  });
  it('without the flag nothing changes: no sustained value, perUse is one proc', () => {
    const { ds } = withItem('upgrade_mag4', { props: { AbilityCooldown: P('AbilityCooldown', 20) }, damage: [proc({ amount: { const: 10 } })] });
    const s = src(run1(ds, 'upgrade_mag4'), 'upgrade_mag4.p');
    expect(s.sustainedPerSecond).toBeNull();
    expect(s.perUse).toBeCloseTo(10, 9);
  });
  it('M35 modifier: Kinetic Dash style +6 rounds shows in the clip and perUse, but not in the sustained cycle', () => {
    const dash = (limited: boolean) => withItem('upgrade_kd', { modifiers: [mod('c', 'clip_size_flat', 6, { scope: 'bullet', ...(limited ? { magazineLimited: true } : {}) })] }).ds;
    const plain = run1(dash(false), 'upgrade_kd');
    const lim1 = run1(dash(true), 'upgrade_kd');
    expect(plain.stats.clipSize.value).toBe(31);
    expect(lim1.stats.clipSize.value).toBe(31);
    // unlimited: cycle = 31 / 9.5238 + 2.35; limited: the 25-round cycle of the bare weapon
    const bare = computeBuild(withItem('upgrade_kd0', {}).ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'], items: ['upgrade_kd0'] }));
    expect(src(lim1, 'weapon').sustainedPerSecond).toBeCloseTo(src(bare, 'weapon').sustainedPerSecond!, 9);
    expect(src(plain, 'weapon').sustainedPerSecond).toBeCloseTo((31 * BULLET) / (31 / HPS + 2.35), 6);
    expect(src(lim1, 'weapon').perUse).toBeCloseTo(31 * BULLET, 9);
    expect(src(lim1, 'weapon').perSecond).toBeCloseTo(HPS * BULLET, 9);
  });
});

describe('Task 14.4 accumulating ability-damage trigger (M34, A120)', () => {
  /** Sleep Dagger 3 x 65 = 195 (slot 1) and a slot-4 hit of 100: ability spirit total 295 before amps. */
  function acc(min: number, extra: Record<string, unknown> = {}, mods: Modifier[] = [], nested = true) {
    const ds = makeFixture();
    ds.abilities[0]!.damage = [{ ...(ds.abilities[0]!.damage[0] as object), hits: { const: 3 } } as never];
    const ult = ds.abilities[3]!;
    ult.props = { Damage: P('Damage', 100) };
    ult.damage = [{ ...common, kind: 'instant', id: 'hit', label: 'Damage', damageType: 'spirit', amount: { prop: 'Damage' }, hits: { const: 1 } } as never];
    ult.modelStatus = 'curated';
    ds.items.push({
      ...ds.items[2]!, key: 'upgrade_acc', name: 'acc', id: 4400000000, cost: 500, conditions: [], modifiers: mods,
      props: { Win: P('Win', 5), Imm: P('Imm', 20) },
      damage: [
        proc({ trigger: 'ability_damage', amount: { const: 50 }, minTriggerDamage: { const: min }, accumulate: { windowSeconds: { prop: 'Win' } }, cooldown: { prop: 'Imm' }, ...(nested ? { onTrigger: ['burn'] } : {}), ...extra }),
        dotP({ id: 'burn', duration: { const: 4 }, dps: { const: 10 } }),
      ],
    } as unknown as Item);
    return ds;
  }
  const go = (ds: Dataset) => computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 0], items: ['upgrade_acc'] }));
  it('W-M34: 195 + 100 = 295 reaches 290: fires once; combo = 295 + 50 explosion + 40 burn', () => {
    const r = go(acc(290));
    const p = src(r, 'upgrade_acc.p');
    expect(p.hitsPerUse).toBe(1);
    expect(p.assumptions).toContain('A120');
    expect(p.approximate).toBe(true);
    expect(r.summary.fullComboDamage).toBeCloseTo(295 + 50 + 40, 6);
  });
  it('295 does not reach 300: no proc, no burn; one hit of 100 would clear 90 but the sum is what counts', () => {
    const r = go(acc(300));
    expect(src(r, 'upgrade_acc.p').hitsPerUse).toBe(0);
    expect(r.summary.fullComboDamage).toBeCloseTo(295, 6);
    expect(src(go(acc(300, { accumulate: undefined })), 'upgrade_acc.p').hitsPerUse).toBe(0); // per-hit rule: 100 < 300 as well
    expect(src(go(acc(250, { accumulate: undefined })), 'upgrade_acc.p').hitsPerUse).toBe(0); // per-hit rule: no single hit reaches 250
    expect(src(go(acc(250)), 'upgrade_acc.p').hitsPerUse).toBe(1); // accumulated: 295 >= 250
  });
  it('amps count toward the sum (295 x 1.2 = 354 >= 300) and item rows are not summed', () => {
    const r = go(acc(300, {}, [enemyMod('amp', 'amp_additive', 20)]));
    expect(src(r, 'upgrade_acc.p').hitsPerUse).toBe(1);
    // the item's own 50 explosion and burn are not in the sum: 300 stays out of reach without the amp even though 295 + 50 + 40 > 300
    expect(src(go(acc(300)), 'upgrade_acc.p').hitsPerUse).toBe(0);
  });
});

describe('Task 14.5 percent_health afterTrigger (M33)', () => {
  /** Sleep Dagger 65 (slot 1), slot-4 hit 100; Tankbuster-like proc with a nested 10% of current health. */
  function tb(min: number, after: boolean) {
    const ds = makeFixture();
    const ult = ds.abilities[3]!;
    ult.props = { Damage: P('Damage', 100) };
    ult.damage = [{ ...common, kind: 'instant', id: 'hit', label: 'Damage', damageType: 'spirit', amount: { prop: 'Damage' }, hits: { const: 1 } } as never];
    ult.modelStatus = 'curated';
    ds.items.push({
      ...ds.items[2]!, key: 'upgrade_tb', name: 'tb', id: 4500000000, cost: 500, conditions: [], modifiers: [], props: { AbilityCooldown: P('AbilityCooldown', 14) },
      damage: [
        proc({ trigger: 'ability_damage', amount: { const: 0 }, minTriggerDamage: { const: min }, cooldown: { prop: 'AbilityCooldown' }, onTrigger: ['cur'] }),
        { ...common, kind: 'percent_health', id: 'cur', label: 'cur', damageType: 'spirit', percentPerSecond: { const: 10 }, of: 'current', duration: { const: 1 }, tickInterval: { const: 1 }, ignoresResist: true, ...(after ? { afterTrigger: true } : {}) } as never,
      ],
    } as unknown as Item);
    return ds;
  }
  const go = (ds: Dataset, target: Record<string, number> = {}) =>
    computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 0], items: ['upgrade_tb'], target: target as never }));
  it('the base is current health minus the triggering hit: Sleep Dagger 65 triggers (threshold 60): 10% x (2500 - 65) = 243.5', () => {
    expect(src(go(tb(60, true)), 'upgrade_tb.cur').perUse).toBeCloseTo(243.5, 9);
    expect(src(go(tb(60, false)), 'upgrade_tb.cur').perUse).toBeCloseTo(250, 9); // flag off: unchanged
  });
  it('the triggering hit is the one that qualifies: threshold 80 is cleared by the slot-4 hit (100): 10% x 2400 = 240', () => {
    expect(src(go(tb(80, true)), 'upgrade_tb.cur').perUse).toBeCloseTo(240, 9);
  });
  it('the hit is its final damage (after resist): 50% spirit resist halves 65 to 32.5: 10% x 2467.5 = 246.75, and the combo carries it once', () => {
    const r = go(tb(60, true), { spiritResistPct: 50 });
    expect(src(r, 'upgrade_tb.cur').perUse).toBeCloseTo(246.75, 9);
    expect(r.summary.fullComboDamage).toBeCloseTo(32.5 + 50 + 246.75, 6);
  });
  it('the base never goes below 0', () => {
    expect(src(go(tb(60, true), { maxHealth: 40 }), 'upgrade_tb.cur').perUse).toBeCloseTo(0, 9);
  });
});

describe('Task 14.6 page_chain floor epsilon (M23)', () => {
  it('Haze with +5% fire rate: 9.99999 x 0.2 + 100/20 = 6.999998 floors to 7, not 6 (data rounds 9.5238)', () => {
    const mk = (fr: boolean) => withItem('upgrade_eps', {
      modifiers: fr ? [mod('fr', 'fire_rate_pct', 5, { scope: 'bullet' })] : [],
      damage: [proc({ amount: { const: 33 }, procChancePct: { const: 20 }, cooldown: { const: 0.2 }, rateModel: 'page_chain' })],
    }).ds;
    const withFr = src(run1(mk(true), 'upgrade_eps'), 'upgrade_eps.p');
    expect(withFr.perSecond).toBeCloseTo((HPS * 1.05 / 7) * 33, 6);
    // no fire-rate source: 9.5238 x 0.2 + 5 = 6.90476 floors to 6
    expect(src(run1(mk(false), 'upgrade_eps'), 'upgrade_eps.p').perSecond).toBeCloseTo((HPS / 6) * 33, 6);
  });
});

describe('Task 14 fix round 1', () => {
  const spP = (base: number) => ({ ...P('Amt', base), value: { base, scales: [{ type: 'spirit' as const, coef: 1, multiply: false }] } }) as never;
  function two(item: Partial<Item> & { props?: Props }, conds: ConditionDef[] = []) {
    const ds = makeFixture();
    const ult = ds.abilities[3]!;
    ult.props = { Damage: P('Damage', 100, [{ type: 'spirit', coef: 1 }]) };
    ult.damage = [{ ...common, kind: 'instant', id: 'hit', label: 'Damage', damageType: 'spirit', amount: { prop: 'Damage' }, hits: { const: 1 } } as never];
    ult.modelStatus = 'curated';
    ds.items.push({ ...ds.items[2]!, key: 'upgrade_fx', name: 'fx', id: 4600000000, cost: 500, props: {}, conditions: conds, modifiers: [], damage: [], ...item } as unknown as Item);
    return ds;
  }
  const go = (ds: Dataset, conditions: Record<string, number | boolean> = {}) =>
    computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 0], items: ['upgrade_fx'], conditions }));

  it('exceptUltimate: +10 spirit power stays build-wide (stat, items) and only the slot-4 ability resolves without it', () => {
    const ds = two({
      props: { Amt: spP(20) },
      modifiers: [mod('sp', 'spirit_power', 10, { exceptUltimate: true } as never)],
      damage: [{ ...common, kind: 'instant', id: 'i', label: 'i', damageType: 'spirit', amount: { prop: 'Amt' }, hits: { const: 1 } } as never],
    });
    const r = go(ds);
    expect(r.stats.spirit_power.value).toBe(10);
    expect(src(r, 'ability_sleep_dagger.hit').perHit.final).toBeCloseTo(65 + 22, 6); // 2.2 x 10
    expect(src(r, 'ability_bullet_flurry.hit').perHit.final).toBeCloseTo(100, 6); // the ult's own cast is left out
    expect(src(r, 'upgrade_fx.i').perHit.final).toBeCloseTo(30, 6); // the item sees 20 + 10
  });

  it('page_chain floor tolerance is relative: 13.605 rounds/s x 1.47 = 19.99935, x 0.2 + 5 = 8.99987 floors to 9, not 8', () => {
    const { ds } = withItem('upgrade_eps2', {
      modifiers: [mod('fr', 'fire_rate_pct', 47, { scope: 'bullet' })],
      damage: [proc({ amount: { const: 33 }, procChancePct: { const: 20 }, cooldown: { const: 0.2 }, rateModel: 'page_chain' })],
    });
    ds.heroes.find((h) => h.key === 'hero_haze')!.weapon.roundsPerSecond = 13.605;
    const s = src(run1(ds, 'upgrade_eps2'), 'upgrade_eps2.p');
    expect(s.perSecond).toBeCloseTo(((13.605 * 1.47) / 9) * 33, 6);
  });

  it('an ability_slot with allowUltimate: false that is given 4 notes the fallback on the extra_cast row', () => {
    const cond: ConditionDef = { kind: 'ability_slot', id: 'item.upgrade_fx.slot', label: 'slot', default: 1, allowUltimate: false };
    const on: ConditionDef = { kind: 'toggle', id: 'item.upgrade_fx.on', label: 'on', default: true };
    const ds = two({ modifiers: [mod('x', 'ability_charges', 0, { condition: on.id, extraCast: true, appliesTo: { kind: 'slot_condition', condition: cond.id } })] }, [cond, on]);
    const refused = src(go(ds, { [cond.id]: 4 }), 'upgrade_fx.extra_cast');
    expect(refused.trace.some((t) => /slot 4 not allowed; using slot 1/i.test(t.label))).toBe(true);
    const fine = src(go(ds, { [cond.id]: 1 }), 'upgrade_fx.extra_cast');
    expect(fine.trace.some((t) => /not allowed/.test(t.label))).toBe(false);
  });

  it('the triggering hit ignores a proc whose condition is off: only the active proc picks the hit (65 not 100)', () => {
    const cond: ConditionDef = { kind: 'toggle', id: 'item.upgrade_fx.on', label: 'on', default: false };
    const ds = two({
      props: { Cd: P('Cd', 14) },
      conditions: [cond],
      damage: [
        proc({ id: 'off', trigger: 'ability_damage', amount: { const: 0 }, minTriggerDamage: { const: 80 }, condition: cond.id }),
        proc({ id: 'on', trigger: 'ability_damage', amount: { const: 0 }, minTriggerDamage: { const: 60 }, cooldown: { prop: 'Cd' }, onTrigger: ['cur'] }),
        { ...common, kind: 'percent_health', id: 'cur', label: 'cur', damageType: 'spirit', percentPerSecond: { const: 10 }, of: 'current', duration: { const: 1 }, tickInterval: { const: 1 }, ignoresResist: true, afterTrigger: true } as never,
      ],
    });
    // dagger 65 reaches 60 (the active proc): 10% x (2500 - 65) = 243.5. The inactive proc's threshold 80 would pick the ult: 240.
    expect(src(go(ds), 'upgrade_fx.cur').perUse).toBeCloseTo(243.5, 9);
  });
});

/* ───────── Final whole-branch review fixes ───────── */

describe('Final review: triggered rows, procDps bases, Lightning Scroll rule, refreshOnHit, negative clamp', () => {
  /** Haze fixture; Sleep Dagger (slot 1) 65 spirit, slot-4 ability 100 spirit; one synthetic item `upgrade_fr`. */
  function fr(item: Partial<Item> & { props?: Props }) {
    const ds = makeFixture();
    const ult = ds.abilities[3]!;
    ult.props = { Damage: P('Damage', 100, [{ type: 'spirit', coef: 1 }]) };
    ult.damage = [{ ...common, kind: 'instant', id: 'hit', label: 'Damage', damageType: 'spirit', amount: { prop: 'Damage' }, hits: { const: 1 } } as never];
    ult.modelStatus = 'curated';
    ds.items.push({ ...ds.items[2]!, key: 'upgrade_fr', name: 'fr', id: 4700000000, cost: 500, props: {}, conditions: [], modifiers: [], damage: [], ...item } as unknown as Item);
    return ds;
  }
  const goFr = (ds: Dataset, abilities: [0 | 'locked', 0 | 'locked', 0 | 'locked', 0 | 'locked'], o: Parameters<typeof build>[1] = {}) =>
    computeBuild(ds, build('hero_haze', { abilities, items: ['upgrade_fr'], ...o }));
  const L4: ['locked', 'locked', 'locked', 'locked'] = ['locked', 'locked', 'locked', 'locked'];
  const curHealth = { ...common, kind: 'percent_health', id: 'cur', label: 'cur', damageType: 'spirit', percentPerSecond: { const: 10 }, of: 'current', duration: { const: 1 }, tickInterval: { const: 1 }, ignoresResist: true, afterTrigger: true } as never;

  it('F1 (Tankbuster shape): with no qualifying ability the nested rows are 0 and say the trigger fires 0 times', () => {
    const ds = fr({
      props: { AbilityCooldown: P('AbilityCooldown', 14) },
      damage: [proc({ trigger: 'ability_damage', amount: { const: 40 }, minTriggerDamage: { const: 60 }, cooldown: { prop: 'AbilityCooldown' }, onTrigger: ['cur'] }), curHealth],
    });
    const none = goFr(ds, L4);
    const cur0 = src(none, 'upgrade_fr.cur');
    expect(cur0.perUse).toBe(0);
    expect(cur0.perSecond).toBe(0);
    expect(cur0.sustainedPerSecond).toBe(0);
    expect(cur0.trace.some((t) => /trigger fires 0 times/i.test(t.label))).toBe(true);
    expect(none.summary.fullComboDamage).toBe(0);
    // a qualifying ability (dagger 65 >= 60): 10% x (2500 - 65) = 243.5 once; a one-tick row has no rate, so perSecond is null
    const hit = goFr(ds, [0, 'locked', 'locked', 'locked']);
    const cur1 = src(hit, 'upgrade_fr.cur');
    expect(cur1.perUse).toBeCloseTo(243.5, 9);
    expect(cur1.perSecond).toBeNull();
    expect(cur1.sustainedPerSecond).toBeCloseTo(243.5 / 14, 9);
    expect(hit.summary.fullComboDamage).toBeCloseTo(65 + 40 + 243.5, 9);
  });

  it('F1 (Spirit Burn shape, M34): below the threshold the explosion and burn are 0; above it unchanged with no rate', () => {
    const burn = dotP({ id: 'burn', dps: { const: 10 }, duration: { const: 5 } });
    const boom = { ...common, kind: 'instant', id: 'boom', label: 'boom', damageType: 'spirit', amount: { const: 50 }, hits: { const: 1 } } as never;
    const mk = (threshold: number) => fr({
      props: { AbilityCooldown: P('AbilityCooldown', 20) },
      damage: [proc({ trigger: 'ability_damage', amount: { const: 0 }, cooldown: { const: 20 }, minTriggerDamage: { const: threshold }, accumulate: { windowSeconds: { const: 5 } }, onTrigger: ['boom', 'burn'] }), boom, burn],
    });
    const miss = goFr(mk(500), [0, 'locked', 'locked', 'locked']); // dagger 65 < 500
    for (const id of ['upgrade_fr.boom', 'upgrade_fr.burn']) {
      expect(src(miss, id).perUse).toBe(0);
      expect(src(miss, id).perSecond).toBe(0);
      expect(src(miss, id).sustainedPerSecond).toBe(0);
    }
    expect(miss.summary.fullComboDamage).toBeCloseTo(65, 9);
    const hit = goFr(mk(60), [0, 'locked', 'locked', 'locked']);
    expect(src(hit, 'upgrade_fr.boom').perUse).toBeCloseTo(50, 9);
    expect(src(hit, 'upgrade_fr.burn').perUse).toBeCloseTo(50, 9);
    expect(src(hit, 'upgrade_fr.burn').perSecond).toBeNull();
    expect(src(hit, 'upgrade_fr.burn').sustainedPerSecond).toBeCloseTo(50 / 20, 9);
    expect(hit.summary.fullComboDamage).toBeCloseTo(65 + 50 + 50, 9);
  });

  it('F4 (Lightning Scroll rule): an ultimateOnly ability_damage proc fires only with an unlocked, damaging slot-4 ability', () => {
    const ds = fr({ damage: [proc({ trigger: 'ability_damage', amount: { const: 50 }, ultimateOnly: true })] });
    const noUlt = goFr(ds, [0, 'locked', 'locked', 'locked']);
    expect(src(noUlt, 'upgrade_fr.p').hitsPerUse).toBe(0);
    expect(src(noUlt, 'upgrade_fr.p').perUse).toBe(0);
    expect(noUlt.summary.fullComboDamage).toBeCloseTo(65, 9);
    expect(goFr(ds, L4).summary.fullComboDamage).toBe(0);
    const ult = goFr(ds, [0, 'locked', 'locked', 0]);
    expect(src(ult, 'upgrade_fr.p').hitsPerUse).toBe(1);
    expect(ult.summary.fullComboDamage).toBeCloseTo(65 + 100 + 50, 9);
  });

  it('F2: procDps is the firing rate and procSustainedDps the sustained one (magazine-limited: 25 x 10 per 20 s)', () => {
    const ds = fr({ props: { AbilityCooldown: P('AbilityCooldown', 20) }, damage: [proc({ amount: { const: 10 }, magazineLimited: true })] });
    const r = goFr(ds, L4);
    expect(r.summary.procDps).toBeCloseTo(HPS * 10, 6); // while firing: per bullet
    expect(r.summary.procSustainedDps).toBeCloseTo(12.5, 9); // one magazine / 20 s
    // a plain proc has no sustained figure of its own: both carry its A11 rate
    const plain = goFr(fr({ damage: [proc({ amount: { const: 100 }, procChancePct: { const: 10 } })] }), L4);
    expect(plain.summary.procDps).toBeCloseTo(HPS * 0.1 * 100, 6);
    expect(plain.summary.procSustainedDps).toBeCloseTo(HPS * 0.1 * 100, 6);
    // none: both 0
    expect(computeBuild(makeFixture(), build('hero_haze')).summary.procSustainedDps).toBe(0);
  });

  it('F5 (refreshOnHit): the build-up row carries the bleed rate, 2%/s of 2500 = 50 per second; sustained scales by (fire time + duration) / cycle', () => {
    const mk = (duration: number, perHitPct: number, refresh: boolean) => fr({
      damage: [
        { ...common, kind: 'build_up', id: 'meter', label: 'meter', damageType: 'spirit', perHitPct: { const: perHitPct }, trigger: 'bullet', onTrigger: 'bleed', ...(refresh ? { refreshOnHit: true } : {}) } as never,
        { ...common, kind: 'percent_health', id: 'bleed', label: 'bleed', damageType: 'spirit', percentPerSecond: { const: 2 }, of: 'max', duration: { const: duration }, tickInterval: null } as never,
      ],
    });
    // 1% per shot = 100 shots: without refresh 9.5238 / 100 x 200 = 19.0476 per second; with it the bleed stays up: 50
    const base = src(goFr(mk(4, 1, false), L4), 'upgrade_fr.meter');
    expect(base.perSecond).toBeCloseTo((HPS / 100) * 200, 6);
    const r = goFr(mk(4, 1, true), L4);
    const bu = src(r, 'upgrade_fr.meter');
    expect(bu.shotsToTrigger).toBe(100);
    expect(bu.perSecond).toBeCloseTo(src(r, 'upgrade_fr.bleed').perSecond!, 9);
    expect(bu.perSecond).toBeCloseTo(50, 9);
    // fire time 25 / 9.5238 = 2.625003 s, reload 2.35 s, cycle 4.975003 s; (2.625003 + 4) / 4.975003 > 1 -> capped at 1 -> 50
    expect(bu.sustainedPerSecond).toBeCloseTo(50, 9);
    expect(bu.assumptions).not.toContain('A24');
    expect(r.summary.procDps).toBeCloseTo(50, 9);
    expect(r.summary.procSustainedDps).toBeCloseTo(50, 9);
    // a 1 s effect: 50 per use over 1 s, 50 per second; sustained = 50 x (2.625003 + 1) / 4.975003 = 36.4321
    const short = src(goFr(mk(1, 1, true), L4), 'upgrade_fr.meter');
    expect(short.perSecond).toBeCloseTo(50, 9);
    expect(short.sustainedPerSecond).toBeCloseTo(50 * (25 / HPS + 1) / (25 / HPS + 2.35), 9);
    expect(short.sustainedPerSecond).toBeCloseTo(36.4321, 3);
  });

  it('F12: A7 (verified spirit-power key names) is listed on spirit rows but does not make them approximate', () => {
    const { ds } = withItem('upgrade_a7', { modifiers: [mod('sp', 'spirit_power', 10, { assumptions: ['A7'], approximate: false })] });
    const r = run1(ds, 'upgrade_a7');
    const base = computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] })).sources.find((x) => x.origin.kind === 'ability')!;
    const dagger = r.sources.find((x) => x.origin.kind === 'ability')!;
    expect(dagger.assumptions).toContain('A7');
    expect(dagger.approximate).toBe(base.approximate);
  });

  it('F7: a negative ability amount is clamped to 0 with a warning, and does not flow into extra casts or the combo', () => {
    const ds = makeFixture();
    ds.abilities[0]!.damage = [{ ...common, kind: 'instant', id: 'hit', label: 'Damage', damageType: 'spirit', amount: { const: -100 }, hits: { const: 2 } } as never];
    const r = computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] }));
    const s = r.sources.find((x) => x.origin.kind === 'ability')!;
    expect(s.perHit.final).toBe(0);
    expect(s.perHit.afterAmps).toBe(0);
    expect(s.perUse).toBe(0);
    expect(r.summary.fullComboDamage).toBe(0);
    expect(r.warnings.map((w) => w.code)).toContain('negative_damage_clamped');
    // a normal ability gives no such warning
    const ok = computeBuild(makeFixture(), build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] }));
    expect(ok.warnings.map((w) => w.code)).not.toContain('negative_damage_clamped');
  });
});
