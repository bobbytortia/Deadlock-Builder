import { describe, expect, it } from 'vitest';
import type { ConditionDef, Dataset, Item, Modifier } from '@dbm/schema';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { computeBuild } from '../src/index.ts';
import { combineMultiplicative, critMultiplier, damageTakenFactor, falloffScale } from '../src/mitigation.ts';
import { resolveValue } from '../src/resolve/index.ts';
import type { Owner } from '../src/types.ts';
import { build } from './helpers.ts';

const ctx = (sp: number) => ({ sp, boons: 0, durationPct: 0, rangePct: 0, cooldownPct: 0, charges: 0 });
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
    const meter = ((25 / (25 / hps + 2.35)) / 5) * 500; // build-up: 20% per hit = 5 shots, triggers the 500 instant
    expect(r.summary.procDps).toBeCloseTo(bullet + head + chain + meter, 3);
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
    // cap doesn't bind: 50%/s of 2500 for 0.1 s = 125 per trigger
    const free = computeBuild(mk(0.1, 50), build('hero_haze', { items: ['upgrade_bu'] }));
    const bu2 = free.sources.find((x) => x.id === 'upgrade_bu.meter')!;
    expect(bu2.perSecond).toBeCloseTo((hps / 5) * 125, 3);
    expect(bu2.sustainedPerSecond).toBeCloseTo((sustHps / 5) * 125, 3);
    expect(free.summary.procDps).toBeCloseTo((sustHps / 5) * 125, 3);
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
