/**
 * M53 (AE6, gate rulings S5–S7): ability charges. Hand-computed cases on the Haze fixture with Sleep Dagger replaced by synthetic
 * props and rows (5.26 per bullet, 9.5238 rounds/s, clip 25, reload 2.35 s, no falloff at 0 m, no resist), plus real charged
 * abilities from data/dataset.json and regression pins on the frozen snapshot.
 *
 * The cast timeline (M53): N charges at t = 0; a cast whenever a charge is held and the gap (AbilityCooldownBetweenCharge) has
 * passed since the last cast; while below N one recharge timer of one cooldown runs, restoring one charge at a time.
 */
import { describe, expect, it } from 'vitest';
import type { BuildInputDraft, BuildType, ConditionDef, Dataset, DamageProfile, FightResult, Item, Modifier, Prop } from '@dbm/schema';
import { Dataset as DatasetSchema } from '@dbm/schema';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { abilityCastTimes, computeBuild, fightDamage } from '../src/index.ts';
import { build, hasDataset, hasSnapshot, loadDataset, loadSnapshot } from './helpers.ts';

const KEY = 'ability_sleep_dagger';
const HIT = `${KEY}.hit`;
const dagger = [0, 'locked', 'locked', 'locked'] as const;
const locked = ['locked', 'locked', 'locked', 'locked'] as const;
const target = { maxHealth: 2500, currentHealthPct: 100, bulletResistPct: 0, spiritResistPct: 0, meleeResistPct: 0, critReductionPct: 0 };

type ScaleType = 'cooldown' | 'charge_cooldown' | 'max_charges';
const P = (key: string, base: number, scale?: ScaleType): Prop => ({
  key, unit: 'flat', label: null, cardType: null, conditional: false,
  value: { base, scales: scale === undefined ? [] : [{ type: scale, coef: 1, multiply: false }] },
});
const common = {
  condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
  falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
};
const hitRow: DamageProfile = { ...common, kind: 'instant', id: 'hit', label: 'Hit', damageType: 'spirit', amount: { const: 100 }, hits: { const: 1 } } as DamageProfile;

interface Opts {
  /** AbilityCharges at T0 (absent: no prop). */
  charges?: number;
  /** The prop carries a `max_charges` scale (as most charged abilities in the data do). */
  maxScale?: boolean;
  /** AbilityCooldownBetweenCharge (with its `charge_cooldown` scale); absent: no prop (gap 0). */
  gap?: number;
  cooldown?: number;
  /** AbilityCharges delta at T1 (an ability that gains charges with an upgrade). */
  t1Charges?: number;
  /** AbilityChargesConditionally (S6: charges from events, not time). */
  conditional?: boolean;
  /** S17: `chargesStack: false` on the ability (its charges do not stack on one target). */
  noStack?: boolean;
  rows?: DamageProfile[];
  conditions?: ConditionDef[];
  modifiers?: Modifier[];
}
/** The fixture with Sleep Dagger's props, rows, conditions and modifiers replaced. */
function charged(o: Opts, ds: Dataset = makeFixture()): Dataset {
  const a = ds.abilities.find((x) => x.key === KEY)!;
  const props: Record<string, Prop> = { AbilityCooldown: P('AbilityCooldown', o.cooldown ?? 10, 'cooldown') };
  if (o.charges !== undefined) props.AbilityCharges = P('AbilityCharges', o.charges, o.maxScale === true ? 'max_charges' : undefined);
  if (o.gap !== undefined) props.AbilityCooldownBetweenCharge = P('AbilityCooldownBetweenCharge', o.gap, 'charge_cooldown');
  if (o.conditional === true) props.AbilityChargesConditionally = P('AbilityChargesConditionally', 1);
  props.ChannelTime = P('ChannelTime', 2);
  a.props = props;
  a.upgrades = [
    { tier: 1, cost: 1, deltas: o.t1Charges === undefined ? {} : { AbilityCharges: { op: 'add', value: o.t1Charges, scales: [] } }, description: null },
    { tier: 2, cost: 2, deltas: {}, description: null },
    { tier: 3, cost: 5, deltas: {}, description: null },
  ];
  a.damage = o.rows ?? [hitRow];
  a.conditions = o.conditions ?? [];
  a.modifiers = o.modifiers ?? [];
  if (o.noStack === true) a.chargesStack = false;
  return ds;
}
function addItem(ds: Dataset, key: string, o: Partial<Item>): Dataset {
  ds.items.push({
    id: 2000000000 + ds.items.length, key, name: key, slot: 'spirit', tier: 1, cost: 800, activation: 'passive', components: [],
    isImbue: false, image: null, description: null, sections: [], props: {}, modifiers: [], damage: [], conditions: [],
    modelStatus: 'curated', modelNotes: null, ...o,
  } as Item);
  return ds;
}
const statMod = (stat: Modifier['stat'], value: number, extra: Partial<Modifier> = {}): Modifier =>
  ({ id: `m_${stat}`, stat, target: 'self', value: { const: value }, scope: 'all', condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, ...extra }) as Modifier;
/** A passive item that grants `ability_charges` (Extra Charge's stat). */
const EXTRA = 'upgrade_test_extra_charge';
const withExtraCharge = (ds: Dataset, n = 1): Dataset => addItem(ds, EXTRA, { modifiers: [statMod('ability_charges', n)] });
/** A passive item with 50% ability cooldown reduction. */
const CDR = 'upgrade_test_cdr';
const withCdr = (ds: Dataset): Dataset => addItem(ds, CDR, { modifiers: [statMod('ability_cooldown_pct', 50)] });

const input = (o: Partial<BuildInputDraft> = {}): BuildInputDraft => build('hero_haze', { abilities: [...dagger], target, ...o });
const fight = (ds: Dataset, o: Partial<BuildInputDraft> = {}, T = 25, damage?: BuildType): FightResult => fightDamage(DatasetSchema.parse(ds), input(o), T, damage);
const report = (ds: Dataset, o: Partial<BuildInputDraft> = {}) => computeBuild(DatasetSchema.parse(ds), input(o));

describe('M53 cast times (abilityCastTimes)', () => {
  it('N ≤ 1 (or no charges) is M38: 0, c, 2c, … while t < T', () => {
    expect(abilityCastTimes(10, 25)).toEqual([0, 10, 20]);
    expect(abilityCastTimes(10, 25, null)).toEqual([0, 10, 20]);
    expect(abilityCastTimes(10, 25, { count: 1, gapSeconds: 3 })).toEqual([0, 10, 20]);
    expect(abilityCastTimes(10, 25, { count: 0, gapSeconds: 3 })).toEqual([0, 10, 20]);
    expect(abilityCastTimes(10, 30, { count: 1, gapSeconds: 0 })).toEqual([0, 10, 20]); // the cast at T is outside [0, T)
    expect(abilityCastTimes(null, 25, { count: 3, gapSeconds: 1 })).toEqual([0]); // no cooldown: one cast, as M38
    expect(abilityCastTimes(10, 0, { count: 3, gapSeconds: 1 })).toEqual([]);
  });
  it('N = 2, gap 3, cooldown 10, 25 s: 0, 3 (second charge), then one per recharge: 10, 20', () => {
    // t 0: 2 → 1 charge, the recharge timer runs 0 → 10. t 3: gap passed, 1 → 0. t 10: restored (timer 10 → 20), cast.
    // t 20: restored, cast. t 30 ≥ 25.
    expect(abilityCastTimes(10, 25, { count: 2, gapSeconds: 3 })).toEqual([0, 3, 10, 20]);
  });
  it('N = 3, cooldown 2 shorter than the gap 5, 16 s: the gap sets the rhythm, 0, 5, 10, 15', () => {
    // each recharge (2 s) is done before the gap (5 s) has passed, so every cast waits only for the gap
    expect(abilityCastTimes(2, 16, { count: 3, gapSeconds: 5 })).toEqual([0, 5, 10, 15]);
  });
  it('N = 3, gap 1, cooldown 10, 30 s: three quick casts, then one per cooldown from the first recharge', () => {
    expect(abilityCastTimes(10, 30, { count: 3, gapSeconds: 1 })).toEqual([0, 1, 2, 10, 20]);
  });
  it('gap 0: all N charges at t = 0', () => {
    expect(abilityCastTimes(10, 25, { count: 2, gapSeconds: 0 })).toEqual([0, 0, 10, 20]);
  });
  it('one charge at a time: a recharge that ends while another is missing starts the next at once', () => {
    // N 2, gap 0, cooldown 4: casts 0, 0 (timer 0 → 4), 4 (restored, timer 4 → 8), 8, 12
    expect(abilityCastTimes(4, 13, { count: 2, gapSeconds: 0 })).toEqual([0, 0, 4, 8, 12]);
    // N 2, gap 6, cooldown 4: 0 (timer 0 → 4), restored at 4 (full, timer stops), 6 (timer 6 → 10), 12 (restored at 10)
    expect(abilityCastTimes(4, 20, { count: 2, gapSeconds: 6 })).toEqual([0, 6, 12, 18]);
  });
  it('a fractional count (an LP ceiling in the bound) counts its whole charges', () => {
    expect(abilityCastTimes(10, 25, { count: 2.5, gapSeconds: 3 })).toEqual([0, 3, 10, 20]);
  });
  it('a fractional cooldown over a long window does not drift: cooldown 0.1, N = 2, gap 0, 30 s', () => {
    // two casts at 0, then one per recharge at 0.1, 0.2, …, 29.9: 2 + 299 = 301 casts, the k-th recharge at k × 0.1
    const t = abilityCastTimes(0.1, 30, { count: 2, gapSeconds: 0 });
    expect(t).toHaveLength(301);
    expect(t[0]).toBe(0);
    expect(t[1]).toBe(0);
    for (let k = 1; k < 300; k++) expect(t[k + 1]!).toBeCloseTo(k * 0.1, 9);
    expect(t[300]!).toBeLessThan(30);
  });
  it('a gap exactly equal to the window: only the first cast (the second would land at T)', () => {
    expect(abilityCastTimes(40, 25, { count: 2, gapSeconds: 25 })).toEqual([0]);
    expect(abilityCastTimes(10, 25, { count: 3, gapSeconds: 25 })).toEqual([0]); // every cast waits for the gap
  });
});

describe('M53 the charge count of an ability (S5, S6)', () => {
  it('rows carry the count and the gap; an ability with no AbilityCharges prop, or 0, has none', () => {
    expect(report(charged({ charges: 2, gap: 3 })).sources.find((s) => s.id === HIT)!.charges).toEqual({ count: 2, gapSeconds: 3 });
    expect(report(charged({})).sources.find((s) => s.id === HIT)!.charges).toBeUndefined();
    expect(report(charged({ charges: 0, gap: 3 })).sources.find((s) => s.id === HIT)!.charges).toBeUndefined();
  });
  it('one charge (Bounce Pad, Consecrating Grenade T3): charged, one cast per cooldown as before', () => {
    const r = fight(charged({ charges: 1, gap: 3 }));
    expect(report(charged({ charges: 1, gap: 3 })).sources.find((s) => s.id === HIT)!.charges).toEqual({ count: 1, gapSeconds: 3 });
    expect(r.bySource[HIT]).toBeCloseTo(300, 9);
  });
  it('no AbilityCharges, or 0: three casts in 25 s (300), even with a bonus-charge item (S5: never to a 0-charge ability)', () => {
    expect(fight(charged({})).bySource[HIT]).toBeCloseTo(300, 9);
    expect(fight(charged({ charges: 0, gap: 3 })).bySource[HIT]).toBeCloseTo(300, 9);
    expect(fight(withExtraCharge(charged({ charges: 0, gap: 3, maxScale: true })), { items: [EXTRA] }).bySource[HIT]).toBeCloseTo(300, 9);
    expect(fight(withExtraCharge(charged({})), { items: [EXTRA] }).bySource[HIT]).toBeCloseTo(300, 9);
  });
  it('N = 2, gap 3: four casts in 25 s (0, 3, 10, 20) = 400', () => {
    expect(fight(charged({ charges: 2, gap: 3 })).bySource[HIT]).toBeCloseTo(400, 9);
  });
  it('N from a tier upgrade (1, +1 at T1): 300 at T0, 400 at T1', () => {
    const ds = charged({ charges: 1, gap: 3, t1Charges: 1 });
    expect(fight(ds).bySource[HIT]).toBeCloseTo(300, 9);
    expect(fight(ds, { abilities: [1, 'locked', 'locked', 'locked'] }).bySource[HIT]).toBeCloseTo(400, 9);
  });
  it('an ability that becomes charged at an upgrade (0, +2 at T1, no max_charges scale) gets bonus charges once charged', () => {
    const ds = withExtraCharge(charged({ charges: 0, gap: 3, t1Charges: 2 }));
    expect(fight(ds, { items: [EXTRA] }).bySource[HIT]).toBeCloseTo(300, 9); // T0: 0 charges, the item adds none
    // T1: 2 + 1 = 3 charges, gap 3: 0, 3, 6, 10, 20
    expect(abilityCastTimes(10, 25, { count: 3, gapSeconds: 3 })).toEqual([0, 3, 6, 10, 20]);
    expect(fight(ds, { items: [EXTRA], abilities: [1, 'locked', 'locked', 'locked'] }).bySource[HIT]).toBeCloseTo(500, 9);
  });
  it('N raised by an ability_charges item (1 + 1 = 2): 400, with or without a max_charges scale on the prop (no double count)', () => {
    for (const maxScale of [false, true]) {
      const ds = withExtraCharge(charged({ charges: 1, gap: 3, maxScale }));
      expect(report(ds, { items: [EXTRA] }).sources.find((s) => s.id === HIT)!.charges).toEqual({ count: 2, gapSeconds: 3 });
      expect(fight(ds, { items: [EXTRA] }).bySource[HIT]).toBeCloseTo(400, 9);
    }
  });
  it('S6: event-charged abilities (AbilityChargesConditionally, or AbilityCooldown 0) cast as before', () => {
    expect(report(charged({ charges: 2, gap: 3, conditional: true })).sources.find((s) => s.id === HIT)!.charges).toBeUndefined();
    expect(fight(charged({ charges: 2, gap: 3, conditional: true })).bySource[HIT]).toBeCloseTo(300, 9);
    const zero = charged({ charges: 4, gap: 3, cooldown: 0 });
    expect(report(zero).sources.find((s) => s.id === HIT)!.charges).toBeUndefined();
    expect(fight(zero).bySource[HIT]).toBeCloseTo(100, 9); // no cooldown: one cast (M38)
  });
});

describe('S17: chargesStack: false (charges that do not stack on one target count as one cast per cooldown)', () => {
  const ds = () => charged({ charges: 2, gap: 3, noStack: true });
  it('the schema keeps the flag; the rows carry no charges', () => {
    expect(DatasetSchema.parse(ds()).abilities.find((a) => a.key === KEY)!.chargesStack).toBe(false);
    expect(report(ds()).sources.find((s) => s.id === HIT)!.charges).toBeUndefined();
  });
  it('fight and combo as an uncharged ability: 3 casts in 25 s (300), combo 100; a bonus-charge item adds nothing', () => {
    expect(fight(ds()).bySource[HIT]).toBeCloseTo(300, 9);
    expect(report(ds()).summary.fullComboDamage).toBeCloseTo(100, 9);
    const extra = withExtraCharge(ds());
    expect(fight(extra, { items: [EXTRA] }).bySource[HIT]).toBeCloseTo(300, 9);
    expect(report(extra, { items: [EXTRA] }).summary.fullComboDamage).toBeCloseTo(100, 9);
  });
  it('appliesTo: charged modifiers still reach it (it is a charged ability in the game): 50% cooldown reduction, cooldown 5', () => {
    const d = addItem(ds(), 'upgrade_test_charged_cdr', { modifiers: [statMod('ability_cooldown_pct', 50, { appliesTo: { kind: 'charged' } })] });
    const row = report(d, { items: ['upgrade_test_charged_cdr'] }).sources.find((s) => s.id === HIT)!;
    expect(row.cooldownSeconds).toBeCloseTo(5, 9);
    expect(fight(d, { items: ['upgrade_test_charged_cdr'] }).bySource[HIT]).toBeCloseTo(500, 9); // 0, 5, 10, 15, 20
  });
});

describe('M53 the gap between charges is not cut by cooldown reduction (S5, A14 narrowed)', () => {
  it('50% cooldown reduction: cooldown 10 → 5, gap stays 3', () => {
    const ds = withCdr(charged({ charges: 2, gap: 3 }));
    const row = report(ds, { items: [CDR] }).sources.find((s) => s.id === HIT)!;
    expect(row.cooldownSeconds).toBeCloseTo(5, 9);
    expect(row.charges).toEqual({ count: 2, gapSeconds: 3 });
    // 5.5 s: casts 0 and 3 (a gap of 1.5 would also give a third at 5)
    expect(abilityCastTimes(5, 5.5, { count: 2, gapSeconds: 3 })).toEqual([0, 3]);
    expect(fight(ds, { items: [CDR] }, 5.5).bySource[HIT]).toBeCloseTo(200, 9);
    // 12 s: 0, 3, 6 (restored at 5), 10 (restored at 10)
    expect(fight(ds, { items: [CDR] }, 12).bySource[HIT]).toBeCloseTo(400, 9);
  });
});

describe('M53 every cast reads the same times', () => {
  it('a charged dot: overlapping casts stack (10 dps for 6 s; casts 0, 3, 10, 20 in 25 s: 60 + 60 + 60 + 50 = 230)', () => {
    const dot = { ...common, kind: 'dot', id: 'dot', label: 'Dot', damageType: 'spirit', dps: { const: 10 }, duration: { const: 6 }, tickInterval: null } as DamageProfile;
    const r = fight(charged({ charges: 2, gap: 3, rows: [dot] }));
    expect(r.bySource[`${KEY}.dot`]).toBeCloseTo(230, 9);
    expect(fight(charged({ rows: [dot] })).bySource[`${KEY}.dot`]).toBeCloseTo(170, 9); // uncharged: 60 + 60 + 50
  });
  it('a charged zone row counts min(duration, stay) per cast (10 dps for 5 s, stay 1.5 s: 15 per cast, 4 casts = 60)', () => {
    const zone = { ...common, kind: 'dot', id: 'area', label: 'Area', damageType: 'spirit', dps: { const: 10 }, duration: { const: 5 }, tickInterval: null, zone: true } as DamageProfile;
    const ds = charged({ charges: 2, gap: 3, rows: [zone] });
    expect(report(ds).sources.find((s) => s.id === `${KEY}.area`)!.perUse).toBeCloseTo(15, 9);
    expect(fight(ds).bySource[`${KEY}.area`]).toBeCloseTo(60, 9);
  });
  it('a zone toggle owned by a charged ability is on over the merged coverage of its casts', () => {
    // casts 0 and 1 (gap 1, cooldown 30, 10 s window), stay 1.5: covered [0, 1.5) ∪ [1, 2.5) = [0, 2.5). Mag 1 fires 0..2.625,
    // so 2.5 s of the 5.3 s of fire are at +20% (bullet shred 20 vs 0 resist): weapon = DPS × (1.2 × 2.5 + 2.8)
    const ZONE = `ability.${KEY}.in_area`;
    const zone = { ...common, kind: 'dot', id: 'area', label: 'Area', damageType: 'spirit', dps: { const: 10 }, duration: { const: 5 }, tickInterval: null, zone: true } as DamageProfile;
    const toggle: ConditionDef = { kind: 'toggle', id: ZONE, label: 'In the area', default: true, zone: true };
    const shred: Modifier = { id: 'shred', stat: 'bullet_resist_shred', target: 'enemy', value: { const: 20 }, scope: 'weapon', condition: ZONE, minTier: 0, citation: null, assumptions: [], approximate: false };
    const ds = charged({ charges: 2, gap: 1, cooldown: 30, rows: [zone], conditions: [toggle], modifiers: [shred] });
    const dps = computeBuild(DatasetSchema.parse(ds), input({ abilities: [...locked] })).sources.find((s) => s.id === 'weapon')!.perSecond!;
    const r = fight(ds, {}, 10);
    expect(r.bySource.weapon).toBeCloseTo(dps * (1.2 * 2.5 + 2.8), 6);
    // one charge: covered [0, 1.5) only
    const one = fight(charged({ charges: 1, gap: 1, cooldown: 30, rows: [zone], conditions: [toggle], modifiers: [shred] }), {}, 10);
    expect(one.bySource.weapon).toBeCloseTo(dps * (1.2 * 1.5 + 3.8), 6);
  });
  it('a charged channel locks the weapon per cast; under Gun it is still left out as a whole (M49)', () => {
    // a 2 s channel dot (10 dps), N 2, gap 5, cooldown 30, 10 s: casts 0 and 5, locks [0, 2) and [5, 7): 6 s unlocked.
    // M38 firing seconds of 6 s: 2.625 + min(6 − 4.975, 2.625) = 3.65
    const beam = { ...common, kind: 'dot', id: 'beam', label: 'Beam', damageType: 'spirit', dps: { const: 10 }, duration: { prop: 'ChannelTime' }, tickInterval: null, channel: true } as DamageProfile;
    const ds = charged({ charges: 2, gap: 5, cooldown: 30, rows: [beam] });
    const dps = computeBuild(DatasetSchema.parse(ds), input({ abilities: [...locked] })).sources.find((s) => s.id === 'weapon')!.perSecond!;
    const r = fight(ds, {}, 10, 'spirit');
    expect(r.bySource[`${KEY}.beam`]).toBeCloseTo(40, 9); // 2 casts × 20
    expect(r.bySource.weapon).toBeCloseTo(dps * 3.65, 6);
    // Gun: casting costs firing time and adds no gun damage, so neither charge is cast
    const g = fight(ds, {}, 10, 'gun');
    expect(g.bySource[`${KEY}.beam`]).toBe(0);
    expect(g.bySource.weapon).toBeCloseTo(dps * 5.3, 6);
  });
  it('an ability-triggered proc fires once per cast: 4 casts × 10 = 40', () => {
    const ds = addItem(charged({ charges: 2, gap: 3 }), 'upgrade_test_burst', {
      damage: [{ ...common, kind: 'on_hit_proc', id: 'burst', label: 'Burst', damageType: 'spirit', trigger: 'ability_damage', amount: { const: 10 }, procChancePct: null, cooldown: null, extraTargets: null } as DamageProfile],
    });
    expect(fight(ds, { items: ['upgrade_test_burst'] }).bySource['upgrade_test_burst.burst']).toBeCloseTo(40, 9);
  });
  it('a once-per-combo proc (M34 accumulate) repeats once per cooldown (0, c, 2c, …), not per charged cast', () => {
    // A: cooldown 40, 2 charges, gap 25, 60 s: casts 0, 25, 50. The combo repeats once per cooldown: 0 and 40. With a proc
    // period of 20 the proc fires at 0 and 40 (2 fires), not at 0, 25 and 50.
    expect(abilityCastTimes(40, 60, { count: 2, gapSeconds: 25 })).toEqual([0, 25, 50]);
    const burn = { ...common, kind: 'on_hit_proc', id: 'burn', label: 'Burn', damageType: 'spirit', trigger: 'ability_damage', amount: { const: 10 }, procChancePct: null, cooldown: { const: 20 }, extraTargets: null, minTriggerDamage: { const: 50 }, accumulate: { windowSeconds: { const: 5 } } } as DamageProfile;
    const ds = addItem(charged({ charges: 2, gap: 25, cooldown: 40 }), 'upgrade_test_accumulate', { damage: [burn] });
    const r = fight(ds, { items: ['upgrade_test_accumulate'] }, 60);
    expect(r.bySource[HIT]).toBeCloseTo(300, 9); // the ability itself still casts 3 times
    expect(r.bySource['upgrade_test_accumulate.burn']).toBeCloseTo(20, 9);
  });
});

describe('M53 combo, sustained, items', () => {
  it('the combo counts N casts (2 × 100); sustained stays one cast per cooldown (100 / 10)', () => {
    const r = report(charged({ charges: 2, gap: 3 }));
    expect(r.summary.fullComboDamage).toBeCloseTo(200, 9);
    const row = r.sources.find((s) => s.id === HIT)!;
    expect(row.perUse).toBeCloseTo(100, 9);
    expect(row.sustainedPerSecond).toBeCloseTo(10, 9);
    expect(report(charged({ charges: 1, gap: 3 })).summary.fullComboDamage).toBeCloseTo(100, 9);
    expect(report(charged({})).summary.fullComboDamage).toBeCloseTo(100, 9);
  });
  it('the combo with a bonus charge: (1 + 1) × 100', () => {
    expect(report(withExtraCharge(charged({ charges: 1, gap: 3, maxScale: true })), { items: [EXTRA] }).summary.fullComboDamage).toBeCloseTo(200, 9);
  });
  it('item actives are unaffected: an active with AbilityCharges 2 still casts once per cooldown', () => {
    const ds = addItem(charged({}), 'upgrade_test_active', {
      activation: 'active',
      props: { AbilityCooldown: P('AbilityCooldown', 10), AbilityCharges: P('AbilityCharges', 2, 'max_charges'), AbilityCooldownBetweenCharge: P('AbilityCooldownBetweenCharge', 1) },
      damage: [{ ...common, kind: 'instant', id: 'blast', label: 'Blast', damageType: 'spirit', amount: { const: 50 }, hits: { const: 1 } } as DamageProfile],
    });
    const r = fight(ds, { items: ['upgrade_test_active'], abilities: [...locked] });
    expect(r.bySource['upgrade_test_active.blast']).toBeCloseTo(150, 9);
    expect(report(ds, { items: ['upgrade_test_active'], abilities: [...locked] }).sources.find((s) => s.id === 'upgrade_test_active.blast')!.charges).toBeUndefined();
  });
  it('an extra cast (M31) repeats one cast of the charged ability, not N', () => {
    const extra: Modifier = { ...statMod('spirit_power', 0), id: 'second_cast', assumptions: ['A26'], approximate: true, appliesTo: { kind: 'charged' }, extraCast: true } as Modifier;
    const ds = addItem(charged({ charges: 2, gap: 3 }), 'upgrade_test_refresh', { activation: 'active', props: { AbilityCooldown: P('AbilityCooldown', 30) }, modifiers: [extra] });
    const r = report(ds, { items: ['upgrade_test_refresh'] });
    expect(r.sources.find((s) => s.id === 'upgrade_test_refresh.extra_cast')!.perUse).toBeCloseTo(100, 9);
    expect(r.summary.fullComboDamage).toBeCloseTo(300, 9); // 2 casts + 1 extra
    const f = fight(ds, { items: ['upgrade_test_refresh'] });
    expect(f.bySource['upgrade_test_refresh.extra_cast']).toBeCloseTo(100, 9); // item cooldown 30: once in 25 s
    expect(f.bySource[HIT]).toBeCloseTo(400, 9);
  });
});

describe.runIf(hasDataset)('M53 on the real dataset', () => {
  const ds = hasDataset ? loadDataset() : (null as unknown as Dataset);
  const rowOf = (heroKey: string, abilities: BuildInputDraft['abilities'], id: string, items: string[] = []) =>
    computeBuild(ds, build(heroKey, { abilities, items })).sources.find((s) => s.id === id);
  it('Seven, Lightning Ball T1: 2 charges, 6 s apart (cooldown 26)', () => {
    const ball = 'citadel_ability_lightning_ball.ball';
    expect(rowOf('hero_gigawatt', [1, 'locked', 'locked', 'locked'], ball)!.charges).toEqual({ count: 2, gapSeconds: 6 });
    expect(rowOf('hero_gigawatt', [0, 'locked', 'locked', 'locked'], ball)!.charges).toEqual({ count: 1, gapSeconds: 6 });
    // the fight at T1 over 10 s: casts at 0 and 6 (the second charge), each a zone dot of min(duration, 1.5 s stay)
    const one = fightDamage(ds, build('hero_gigawatt', { abilities: [0, 'locked', 'locked', 'locked'] }), 10).bySource[ball]!;
    const two = fightDamage(ds, build('hero_gigawatt', { abilities: [1, 'locked', 'locked', 'locked'] }), 10).bySource[ball]!;
    expect(two).toBeCloseTo(2 * one, 6); // the same per-cast damage at T0 and T1 (T1 only adds the charge)
  });
  it('McGinnis, Mini Turret T2: 3 charges, 3 s apart; with Extra Charge 4', () => {
    const turret = 'citadel_ability_shieldedsentry.turret';
    expect(rowOf('hero_forge', [2, 'locked', 'locked', 'locked'], turret)!.charges).toEqual({ count: 3, gapSeconds: 3 });
    expect(rowOf('hero_forge', [2, 'locked', 'locked', 'locked'], turret, ['upgrade_extra_charge'])!.charges).toEqual({ count: 4, gapSeconds: 3 });
  });
  it('S17: Lady Geist, Life Drain T3 (3 charges, chargesStack false): no charges, the same casts as T2 in 10 s', () => {
    const drain = 'ability_life_drain.drain';
    const at = (t: 2 | 3) => build('hero_ghost', { abilities: ['locked', t, 'locked', 'locked'], items: ['upgrade_extra_charge'] });
    expect(ds.abilities.find((a) => a.key === 'ability_life_drain')!.chargesStack).toBe(false);
    expect(computeBuild(ds, at(3)).sources.find((s) => s.id === drain)!.charges).toBeUndefined();
    const perUse = (t: 2 | 3) => computeBuild(ds, at(t)).sources.find((s) => s.id === drain)!.perUse!;
    expect(fightDamage(ds, at(3), 10).bySource[drain]! / perUse(3)).toBeCloseTo(fightDamage(ds, at(2), 10).bySource[drain]! / perUse(2), 9);
  });
  it('Graves, Jar of Dead (AbilityCooldown 0) and Wraith, Card Trick (AbilityChargesConditionally): not charged (S6)', () => {
    for (const [hero, key] of [['hero_necro', 'ability_necro_hauntingskull'], ['hero_wraith', 'citadel_ability_card_toss']] as const) {
      const h = ds.heroes.find((x) => x.key === hero)!;
      const slot = h.abilityKeys.indexOf(key);
      const abilities: BuildInputDraft['abilities'] = ['locked', 'locked', 'locked', 'locked'];
      abilities[slot] = 3;
      for (const s of computeBuild(ds, build(hero, { abilities })).sources) if (s.origin.kind === 'ability') expect(s.charges).toBeUndefined();
    }
  });
});

describe.runIf(hasSnapshot)('regression pins: heroes with no charged ability at any tier (S7) are unchanged', () => {
  // recorded before M53 on testdata/dataset-2026-11-26.json: 10 boons; all T3 over 10 s, and tiers 1/2/0/1 with Extra Charge,
  // Rapid Recharge and Refresher over 25 s. M54 (Task 4): Calico's Leaping Slash `ImpactDamage` now adds 0.8 × light melee
  // (78.8 at 10 boons): +63.04 per cast (was 874.106696 / 383.786696 and 1690.904168 / 283.960168)
  const ds = hasSnapshot ? loadSnapshot() : (null as unknown as Dataset);
  const items = ['upgrade_extra_charge', 'upgrade_rapid_recharge', 'upgrade_ability_refresher'];
  const pins: Array<[string, BuildInputDraft['abilities'], string[], number, number, number]> = [
    ['hero_nano', [3, 3, 3, 3], [], 10, 937.146696, 446.82669599999997],
    ['hero_nano', [1, 2, 0, 1], items, 25, 1816.984168, 347.00016800000003],
    ['hero_synth', [3, 3, 3, 3], [], 10, 1392.39120864, 993.845],
    ['hero_synth', [1, 2, 0, 1], items, 25, 2322.175, 875.795],
    ['hero_warden', [3, 3, 3, 3], [], 10, 888.6056543999999, 238.74078400000002],
    ['hero_warden', [1, 2, 0, 1], items, 25, 1911.742672, 363.242672],
  ];
  it('none of the three has an AbilityCharges prop or delta', () => {
    for (const hero of ['hero_nano', 'hero_synth', 'hero_warden']) {
      for (const k of ds.heroes.find((h) => h.key === hero)!.abilityKeys) {
        const a = ds.abilities.find((x) => x.key === k)!;
        expect('AbilityCharges' in a.props || a.upgrades.some((u) => 'AbilityCharges' in u.deltas)).toBe(false);
      }
    }
  });
  for (const [hero, abilities, its, T, f, c] of pins) {
    it(`${hero} ${abilities.join('/')} ${its.length} items ${T} s: fight ${f}, combo ${c}`, () => {
      const draft = build(hero, { boons: 10, abilities, items: its });
      expect(fightDamage(ds, draft, T).total).toBe(f);
      expect(computeBuild(ds, draft).summary.fullComboDamage).toBe(c);
    });
  }
});
