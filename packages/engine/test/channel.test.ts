/**
 * M49 (A157): the weapon does not fire while a channel runs. Hand-computed cases on the Haze fixture
 * (5.26 per bullet, 9.5238 rounds/s, clip 25, reload 2.35 s, no falloff at 0 m, no resist).
 * M38's firing timeline: mag 1 fires 0..2.625, reload to 4.975, mag 2 to 7.600, reload to 9.950, then mag 3; in 10 s 5.3 s of fire.
 * With a lock the timeline pauses (neither fire nor reload runs), so the firing seconds in [0, T) are M38's firing seconds of
 * the unlocked time T − locked.
 */
import { describe, expect, it } from 'vitest';
import type { BuildInputDraft, BuildType, ConditionDef, Dataset, DamageProfile, FightResult, Item, Modifier } from '@dbm/schema';
import { DamageProfile as DamageProfileSchema } from '@dbm/schema';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { computeBuild, fightDamage, measure } from '../src/index.ts';
import { build, hasDataset, loadDataset } from './helpers.ts';

const locked = ['locked', 'locked', 'locked', 'locked'] as const;
const dagger = [0, 'locked', 'locked', 'locked'] as const;
/** The fixture weapon's per-second damage (5.26 × 9.5238…) and hits per second, read from the engine. */
const weaponRow = computeBuild(makeFixture(), build('hero_haze', { abilities: ['locked', 'locked', 'locked', 'locked'] })).sources.find((s) => s.id === 'weapon')!;
const HAZE_DPS = weaponRow.perSecond!;
const HPS = HAZE_DPS / 5.26;
const P = (key: string, base: number) => ({
  key, unit: 'flat' as const, label: null, cardType: null, conditional: false, value: { base, scales: [] },
});
const common = {
  condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
  falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
};
/** One magazine: 25 rounds at 9.5238/s = 2.62501 s. */
const MAG = 25 / HPS;
/** M38 firing seconds in [0, t) of the Haze fixture timeline, by hand: magazines of MAG s with 2.35 s reloads between. */
const fireSec = (t: number): number => {
  let fire = 0;
  let at = 0;
  for (;;) {
    if (at >= t) return fire;
    fire += Math.min(MAG, t - at);
    at += MAG + 2.35;
  }
};

/**
 * Sleep Dagger replaced by one row: a channel dot of 10 DPS (continuous) for `duration` s (`channel: true`), or (`instant`) a
 * 100 hit that ends a `duration` s channel (`channel: { duration }`). Cooldown `cooldown`.
 */
function channelHaze(o: { duration: number; cooldown: number; kind?: 'dot' | 'instant'; channel?: boolean }, ds: Dataset = makeFixture()): Dataset {
  const a = ds.abilities[0]!;
  a.props = {
    AbilityCooldown: P('AbilityCooldown', o.cooldown),
    AbilityChannelTime: { ...P('AbilityChannelTime', o.duration), value: { base: o.duration, scales: [{ type: 'duration' as const, coef: 1, multiply: false }] } },
  };
  const on = o.channel !== false;
  a.damage = [
    o.kind === 'instant'
      ? { ...common, kind: 'instant', id: 'hit', label: 'Hit', damageType: 'spirit', amount: { const: 100 }, hits: { const: 1 }, ...(on ? { channel: { duration: { prop: 'AbilityChannelTime' } } } : {}) }
      : { ...common, kind: 'dot', id: 'beam', label: 'Beam', damageType: 'spirit', dps: { const: 10 }, duration: { prop: 'AbilityChannelTime' }, tickInterval: null, ...(on ? { channel: true as const } : {}) },
  ];
  a.modifiers = [];
  a.conditions = [];
  return ds;
}
function addItem(ds: Dataset, key: string, o: Partial<Item>): Dataset {
  ds.items.push({
    id: 2000000000 + ds.items.length, key, name: key, slot: 'spirit', tier: 1, cost: 500, activation: 'passive', components: [],
    isImbue: false, image: null, description: null, sections: [], props: {}, modifiers: [], damage: [], conditions: [],
    modelStatus: 'curated', modelNotes: null, ...o,
  } as Item);
  return ds;
}
/**
 * The lock cases are read with the Spirit build type, under which a channel is always cast (its rows are spirit and the lock
 * only costs gun damage, M49); the cast choice has its own cases below.
 */
const run = (ds: Dataset, o: Partial<BuildInputDraft> = {}, T = 10, damage: BuildType = 'spirit'): FightResult =>
  fightDamage(ds, build('hero_haze', { abilities: [...dagger], items: [], ...o }), T, damage);
const sums = (r: FightResult): void => {
  expect(r.gun + r.spirit).toBeCloseTo(r.total, 9);
  expect(Object.values(r.bySource).reduce((a, x) => a + x, 0)).toBeCloseTo(r.total, 9);
};

describe('schema (M49)', () => {
  const dot = { ...common, id: 'd', label: 'd', damageType: 'spirit', kind: 'dot', dps: { const: 10 }, duration: { const: 5 }, tickInterval: null };
  const hit = { ...common, id: 'h', label: 'h', damageType: 'spirit', kind: 'instant', amount: { const: 1 }, hits: { const: 1 } };
  it('a dot takes channel: true or { duration }; an instant only { duration }; nothing else', () => {
    expect(DamageProfileSchema.safeParse({ ...dot, channel: true }).success).toBe(true);
    expect(DamageProfileSchema.safeParse({ ...dot, channel: { duration: { prop: 'X' } } }).success).toBe(true);
    expect(DamageProfileSchema.safeParse({ ...dot, channel: false }).success).toBe(false);
    expect(DamageProfileSchema.safeParse({ ...hit, channel: { duration: { const: 1.4 } } }).success).toBe(true);
    expect(DamageProfileSchema.safeParse({ ...hit, channel: true }).success).toBe(false);
    expect(DamageProfileSchema.safeParse({ ...hit, channel: { duration: { const: 1 }, extra: 1 } }).success).toBe(false);
    expect(DamageProfileSchema.safeParse({ ...dot, kind: 'pulse', perPulse: { const: 1 }, interval: { const: 1 }, channel: true }).success).toBe(true); // stripped
    expect('channel' in DamageProfileSchema.parse({ ...dot, kind: 'pulse', perPulse: { const: 1 }, interval: { const: 1 }, channel: true })).toBe(false);
  });
});

describe('M49 the weapon is locked while a channel runs', () => {
  it('W-C1 one channel dot of 2 s in 10 s: weapon and bullet proc fire 5.25 s instead of 5.3', () => {
    // lock [0, 2): the timeline starts at t = 2, so the firing seconds are M38's for 8 s: 2.625 + min(8 − 4.975, 2.625) = 5.25
    expect(fireSec(8)).toBeCloseTo(5.25, 4);
    expect(fireSec(10)).toBeCloseTo(5.3, 12);
    const r = run(channelHaze({ duration: 2, cooldown: 30 }));
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * fireSec(8), 9);
    // with Tesla Bullets (its spirit power raises the bullet): the weapon and the bullet proc (a rate row) both scale by 5.25 / 5.3
    const tesla = { items: ['upgrade_chain_lightning'] };
    const t = run(channelHaze({ duration: 2, cooldown: 30 }), tesla);
    const plain = run(channelHaze({ duration: 2, cooldown: 30, channel: false }), tesla);
    const shock = 'upgrade_chain_lightning.shock';
    expect(t.bySource.weapon).toBeCloseTo(plain.bySource.weapon! * (fireSec(8) / 5.3), 9);
    expect(t.bySource[shock]).toBeCloseTo(plain.bySource[shock]! * (fireSec(8) / 5.3), 9);
    sums(t);
    // the channel's own damage is unchanged: 10 × 2 = 20
    expect(r.bySource['ability_sleep_dagger.beam']).toBeCloseTo(20, 9);
    expect(r.abilities).toBeCloseTo(20, 9);
    sums(r);
  });
  it('W-C2 two casts in the window (cooldown 6, 1.5 s each): locks [0, 1.5) and [6, 7.5), firing 4.65 s', () => {
    // unlocked time 10 − 3 = 7: 2.625 + min(7 − 4.975, 2.625) = 4.65. Real time: mag 1 1.5..4.125, reload to 6, paused to 7.5,
    // 0.475 s more to 7.975, mag 2 7.975..10 (2.025 s)
    expect(fireSec(7)).toBeCloseTo(4.65, 4);
    const r = run(channelHaze({ duration: 1.5, cooldown: 6 }));
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * fireSec(7), 9);
    expect(r.bySource['ability_sleep_dagger.beam']).toBeCloseTo(30, 9); // 2 casts × 15
    sums(r);
  });
  it('W-C3 a channel longer than the window: lock [0, 10), the weapon and bullet procs deal 0', () => {
    const r = run(channelHaze({ duration: 12, cooldown: 30 }), { items: ['upgrade_chain_lightning'] });
    expect(r.bySource.weapon).toBe(0);
    expect(r.bySource['upgrade_chain_lightning.shock']).toBe(0);
    expect(r.gun).toBe(0);
    expect(r.bySource['ability_sleep_dagger.beam']).toBeCloseTo(100, 9); // the ticks before T: 10 × 10
    expect(r.total).toBeCloseTo(100, 9);
    sums(r);
  });
  it('W-C4 an instant that ends a 1.4 s charge-up (channel: { duration }), cooldown 4: locks [0, 1.4), [4, 5.4), [8, 9.4)', () => {
    // unlocked 10 − 4.2 = 5.8: 2.625 + min(5.8 − 4.975, 2.625) = 3.45
    expect(fireSec(5.8)).toBeCloseTo(3.45, 4);
    const r = run(channelHaze({ duration: 1.4, cooldown: 4, kind: 'instant' }));
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * fireSec(5.8), 9);
    expect(r.bySource['ability_sleep_dagger.hit']).toBeCloseTo(300, 9);
    sums(r);
  });
  it('W-C5 overlapping locks merge: a 5 s channel every 4 s locks [0, 10) once', () => {
    const r = run(channelHaze({ duration: 5, cooldown: 4 }));
    expect(r.bySource.weapon).toBe(0);
    // casts at 0, 4, 8: 50 + 50 + 10 × 2 (the ticks before T) = 120; each cast's damage is unchanged
    expect(r.bySource['ability_sleep_dagger.beam']).toBeCloseTo(120, 9);
  });
  it('W-C6 cooldown reduction adds casts and so locks more: weapon damage falls, the channel damage rises', () => {
    const slow = run(channelHaze({ duration: 2, cooldown: 6 })); // locks [0, 2), [6, 8): unlocked 6 -> 2.625 + 1.025 = 3.65
    const fast = run(channelHaze({ duration: 2, cooldown: 4 })); // locks [0, 2), [4, 6), [8, 10): unlocked 4 -> 2.625
    expect(slow.bySource.weapon).toBeCloseTo(HAZE_DPS * fireSec(6), 9);
    expect(fast.bySource.weapon).toBeCloseTo(HAZE_DPS * fireSec(4), 9);
    expect(fast.bySource['ability_sleep_dagger.beam']).toBeGreaterThan(slow.bySource['ability_sleep_dagger.beam']!);
  });
  it('W-C7 a locked ability (no channel row in the build) changes nothing', () => {
    const ds = channelHaze({ duration: 12, cooldown: 30 });
    const r = run(ds, { abilities: [...locked] });
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * fireSec(10), 9);
  });
  it('W-C8 ability-triggered procs and item actives are unchanged by the lock', () => {
    const mk = (channel: boolean) => addItem(channelHaze({ duration: 2, cooldown: 4, kind: 'instant', channel }), 'upgrade_burst', {
      activation: 'active',
      props: { AbilityCooldown: P('AbilityCooldown', 6) },
      damage: [
        { ...common, kind: 'on_hit_proc', id: 'burst', label: 'Burst', damageType: 'spirit', trigger: 'ability_damage', amount: { const: 10 }, procChancePct: null, cooldown: null, extraTargets: null } as DamageProfile,
      ],
    });
    const a = run(mk(true), { items: ['upgrade_burst'] });
    const b = run(mk(false), { items: ['upgrade_burst'] });
    expect(a.bySource['upgrade_burst.burst']).toBe(b.bySource['upgrade_burst.burst']);
    expect(a.bySource['ability_sleep_dagger.hit']).toBe(b.bySource['ability_sleep_dagger.hit']);
    expect(a.bySource.weapon).toBeLessThan(b.bySource.weapon!);
  });
  it('W-C9 other measures are unchanged: combo and weapon DPS', () => {
    const input = build('hero_haze', { abilities: [...dagger], items: ['upgrade_chain_lightning'] });
    const on = channelHaze({ duration: 2, cooldown: 30 });
    const off = channelHaze({ duration: 2, cooldown: 30, channel: false });
    expect(measure(on, input, { kind: 'weapon' })).toBe(measure(off, input, { kind: 'weapon' }));
    expect(measure(on, input, { kind: 'combo' })).toBe(measure(off, input, { kind: 'combo' }));
    expect(computeBuild(on, input).summary.fullComboDamage).toBe(computeBuild(off, input).summary.fullComboDamage);
  });
  it('W-C10 an ability duration bonus lengthens a channel dot and its lock (channel: true reads the row duration)', () => {
    const ds = addItem(channelHaze({ duration: 2, cooldown: 30 }), 'upgrade_dur', {
      modifiers: [{ id: 'd', stat: 'ability_duration_pct', target: 'self', value: { const: 50 }, scope: 'all', condition: null, minTier: 0, citation: null, assumptions: [], approximate: false } as Modifier],
    });
    const r = run(ds, { items: ['upgrade_dur'] });
    // channel 3 s: unlocked 7 -> 4.65
    expect(r.bySource['ability_sleep_dagger.beam']).toBeCloseTo(30, 9);
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * fireSec(7), 9);
  });
});

describe('M49 a channel is cast only when it raises the measured value', () => {
  // weapon 5.26 × 9.5238 = 50.095 per firing second; in 10 s it fires fireSec(10) = 5.3 s
  it('W-C13 worth casting (any): a 2 s, 20-damage channel costs fireSec(10) − fireSec(8) = 0.05 s of fire (2.5); cast', () => {
    const r = run(channelHaze({ duration: 2, cooldown: 30 }), {}, 10, 'any');
    expect(r.bySource['ability_sleep_dagger.beam']).toBeCloseTo(20, 9);
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * fireSec(8), 9);
    expect(r.total).toBeCloseTo(HAZE_DPS * fireSec(8) + 20, 9);
    expect(fightDamage(channelHaze({ duration: 2, cooldown: 30 }), build('hero_haze', { abilities: [...dagger] }), 10).total).toBe(r.total); // any is the default
  });
  it('W-C14 not worth casting (any, gun): two 1.5 s casts deal 30 but cost 0.65 s of fire (32.56); not cast, the plain weapon', () => {
    const ds = channelHaze({ duration: 1.5, cooldown: 6 });
    for (const damage of ['any', 'gun'] as const) {
      const r = run(ds, {}, 10, damage);
      expect(r.bySource['ability_sleep_dagger.beam']).toBe(0);
      expect(r.abilities).toBe(0);
      expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * fireSec(10), 9);
      expect(r.total).toBeCloseTo(HAZE_DPS * 5.3, 9);
    }
    // Spirit: cast (its value is the spirit class, which only the cast adds to)
    const sp = run(ds, {}, 10, 'spirit');
    expect(sp.spirit).toBeCloseTo(30, 9);
    expect(sp.bySource.weapon).toBeCloseTo(HAZE_DPS * fireSec(7), 9);
  });
  it('W-C15 gun never casts a channel, even one worth casting under any', () => {
    const r = run(channelHaze({ duration: 2, cooldown: 30 }), {}, 10, 'gun');
    expect(r.bySource['ability_sleep_dagger.beam']).toBe(0);
    expect(r.gun).toBeCloseTo(HAZE_DPS * 5.3, 9);
  });
  it('W-C16 two channels, only one worth it: the 200 hit after a 1 s lock is cast, the 10 dps × 1.5 s beam every 6 s is not', () => {
    // A = beam (as W-C14), B = slot 2: one 200 hit ending a 1 s channel, cooldown 30. Totals by hand (W = 50.095 / s of fire):
    // none: W × 5.3 = 265.50; B: lock [0, 1), fireSec(9) = 5.25 -> W × 5.25 + 200 = 463.00;
    // A: fireSec(7) = 4.65 -> W × 4.65 + 30 = 262.94; both: B's lock lies inside A's -> W × 4.65 + 230 = 462.94. Best: B only.
    const ds = channelHaze({ duration: 1.5, cooldown: 6 });
    const b = ds.abilities[1]!;
    b.props = { AbilityCooldown: P('AbilityCooldown', 30), AbilityChannelTime: P('AbilityChannelTime', 1) };
    b.damage = [{ ...common, kind: 'instant', id: 'hit', label: 'Hit', damageType: 'spirit', amount: { const: 200 }, hits: { const: 1 }, channel: { duration: { prop: 'AbilityChannelTime' } } }];
    b.modifiers = [];
    b.conditions = [];
    b.modelStatus = 'curated';
    const r = run(ds, { abilities: [0, 0, 'locked', 'locked'] }, 10, 'any');
    expect(fireSec(9)).toBeCloseTo(5.25, 4);
    expect(r.bySource['ability_smoke_bomb.hit']).toBeCloseTo(200, 9);
    expect(r.bySource['ability_sleep_dagger.beam']).toBe(0);
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * fireSec(9), 9);
    expect(r.total).toBeCloseTo(HAZE_DPS * fireSec(9) + 200, 9);
    expect(r.total).toBeGreaterThan(HAZE_DPS * fireSec(7) + 230);
    sums(r);
  });
  it('W-C17 measure and the FightResult agree: the chosen casts are the build type\'s', () => {
    const ds = channelHaze({ duration: 1.5, cooldown: 6 });
    const input = build('hero_haze', { abilities: [...dagger] });
    for (const damage of ['any', 'gun', 'spirit'] as const) {
      const f = fightDamage(ds, input, 10, damage);
      const m = measure(ds, input, { kind: 'fight', windowSeconds: 10, damage });
      expect(m).toBe(damage === 'gun' ? f.gun : damage === 'spirit' ? f.spirit : f.total);
    }
    expect(measure(ds, input, { kind: 'fight', windowSeconds: 10 })).toBe(fightDamage(ds, input, 10).total);
  });
});

describe('M49 extra casts never repeat a channel', () => {
  /**
   * The channel fixture plus the ultimate (slot 4) as one 100 hit, cooldown 30, and a Refresher-style item (M31): one extra cast
   * of every ability, toggle on, cooldown 200 (one use at t = 0). The extra-cast row's per-use is beam + 100 (the combo keeps
   * it); in the fight only the ultimate's 100 counts, whether the channel is cast or not.
   */
  function refresher(o: { duration: number; cooldown: number }): Dataset {
    const ds = channelHaze(o);
    const ult = ds.abilities[3]!;
    ult.props = { AbilityCooldown: P('AbilityCooldown', 30) };
    ult.damage = [{ ...common, kind: 'instant', id: 'hit', label: 'Hit', damageType: 'spirit', amount: { const: 100 }, hits: { const: 1 } }];
    ult.modelStatus = 'curated';
    const toggle: ConditionDef = { kind: 'toggle', id: 'item.upgrade_e20.on', label: 'Used', default: true };
    return addItem(ds, 'upgrade_e20', {
      activation: 'active', props: { AbilityCooldown: P('AbilityCooldown', 200) }, conditions: [toggle],
      modifiers: [{ id: 'x', stat: 'ability_charges', target: 'self', value: { const: 0 }, scope: 'all', condition: toggle.id, minTier: 0, citation: null, assumptions: [], approximate: false, extraCast: true } as Modifier],
    });
  }
  const go = (ds: Dataset, damage: BuildType) => run(ds, { abilities: [0, 'locked', 'locked', 0], items: ['upgrade_e20'] }, 10, damage);
  it('W-C18 channel cast (2 s, 20; any and spirit): the extra cast counts the ultimate only, 100 (its row per-use is 120)', () => {
    const ds = refresher({ duration: 2, cooldown: 30 });
    const row = computeBuild(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 0], items: ['upgrade_e20'] })).sources.find((x) => x.id === 'upgrade_e20.extra_cast')!;
    expect(row.perUse).toBeCloseTo(120, 9); // computeBuild's row and the combo are unchanged
    for (const damage of ['any', 'spirit'] as const) {
      const r = go(ds, damage);
      expect(r.bySource['ability_sleep_dagger.beam']).toBeCloseTo(20, 9);
      expect(r.bySource['upgrade_e20.extra_cast']).toBeCloseTo(100, 9);
      expect(r.spirit).toBeCloseTo(20 + 100 + 100, 9);
      expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * fireSec(8), 9);
      sums(r);
    }
  });
  it('W-C19 channel not cast (1.5 s every 6 s; any and gun): still only the ultimate\'s 100 (its row per-use is 115)', () => {
    const ds = refresher({ duration: 1.5, cooldown: 6 });
    for (const damage of ['any', 'gun'] as const) {
      const r = go(ds, damage);
      expect(r.bySource['ability_sleep_dagger.beam']).toBe(0);
      expect(r.bySource['upgrade_e20.extra_cast']).toBeCloseTo(100, 9);
      expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * 5.3, 9);
      expect(r.gun).toBeCloseTo(HAZE_DPS * 5.3, 9);
      expect(r.total).toBeCloseTo(HAZE_DPS * 5.3 + 100 + 100, 9);
    }
    // Spirit casts it: beam 2 × 15, extra cast still 100
    const sp = go(ds, 'spirit');
    expect(sp.bySource['ability_sleep_dagger.beam']).toBeCloseTo(30, 9);
    expect(sp.bySource['upgrade_e20.extra_cast']).toBeCloseTo(100, 9);
    expect(sp.spirit).toBeCloseTo(230, 9);
  });
  it.skipIf(!hasDataset)('W-C20 review probe: Bebop, Refresher used, gun: the extra cast leaves out Hyper Beam\'s share', () => {
    const live = loadDataset();
    const input = build('hero_bebop', { abilities: [3, 3, 3, 3], items: ['upgrade_ability_refresher'], conditions: { 'item.upgrade_ability_refresher.used': true } });
    const row = computeBuild(live, input).sources.find((x) => x.id === 'upgrade_ability_refresher.extra_cast')!;
    const beamShare = computeBuild(live, input).sources.filter((x) => x.origin.kind === 'ability' && x.origin.key === 'citadel_ability_bebop_laser_beam').reduce((a, x) => a + (x.perUse ?? 0), 0);
    expect(beamShare).toBeGreaterThan(0);
    const values: Record<string, number> = {};
    for (const damage of ['any', 'gun', 'spirit'] as const) {
      const f = fightDamage(live, input, 10, damage);
      // one use at t = 0: the extra cast is the row's per-use without the beam's share, whether the beam is cast or not
      expect(f.bySource['upgrade_ability_refresher.extra_cast']!, damage).toBeCloseTo(row.perUse! - beamShare, 6);
      values[damage] = damage === 'gun' ? f.gun : damage === 'spirit' ? f.spirit : f.total;
    }
    expect(fightDamage(live, input, 10, 'gun').bySource['citadel_ability_bebop_laser_beam.beam']).toBe(0);
    // b04cbe0 counted the beam's share too: any 8476 / gun 472 / spirit 8476 with extra_cast 4428; now 4285 / 472 / 4285, 238
    expect(values.gun).toBeGreaterThan(0);
  });
});

describe('M49 the not-cast path with other fight parts', () => {
  it('W-C21 an ability-triggered proc gets no cast times from an uncast channel (any: 30 + 2 < 32.56, not cast); spirit casts it', () => {
    const ds = addItem(channelHaze({ duration: 1.5, cooldown: 6 }), 'upgrade_burst', {
      damage: [{ ...common, kind: 'on_hit_proc', id: 'burst', label: 'Burst', damageType: 'spirit', trigger: 'ability_damage', amount: { const: 1 }, procChancePct: null, cooldown: null, extraTargets: null } as DamageProfile],
    });
    const any = run(ds, { items: ['upgrade_burst'] }, 10, 'any');
    expect(any.bySource['ability_sleep_dagger.beam']).toBe(0);
    expect(any.bySource['upgrade_burst.burst']).toBe(0);
    expect(any.total).toBeCloseTo(HAZE_DPS * 5.3, 9);
    const sp = run(ds, { items: ['upgrade_burst'] }, 10, 'spirit');
    expect(sp.bySource['upgrade_burst.burst']).toBeCloseTo(2, 9); // 2 casts × 1
    expect(sp.spirit).toBeCloseTo(32, 9);
  });
  it('W-C22 the cast choice with zone blending: a 1.5 s zone at t = 0 and a 1.5 s channel every 6 s', () => {
    // not cast: the W-G7 split, firing 1.5 s covered (× 1.2) and 3.8 s not: weapon W × 5.6, zap HPS × 5.6, area 20.
    // cast: locks [0, 1.5), [6, 7.5): no firing while covered, 4.65 s after: W × 4.65 + HPS × 4.65 + 30 + 20, lower.
    const ZONE = 'item.upgrade_zone.in_area';
    const toggle: ConditionDef = { kind: 'toggle', id: ZONE, label: 'Target stands in the area', default: true, zone: true };
    const shred: Modifier = { id: 'shred', stat: 'bullet_resist_shred', target: 'enemy', value: { const: 20 }, scope: 'weapon', condition: ZONE, minTier: 0, citation: null, assumptions: [], approximate: false };
    const ds = addItem(channelHaze({ duration: 1.5, cooldown: 6 }), 'upgrade_zone', {
      slot: 'weapon', activation: 'active', props: { AbilityCooldown: P('AbilityCooldown', 30) }, conditions: [toggle], modifiers: [shred],
      damage: [
        { ...common, kind: 'dot', id: 'area', label: 'Area', damageType: 'spirit', dps: { const: 10 }, duration: { const: 5 }, tickInterval: { const: 0.5 }, zone: true },
        { ...common, kind: 'on_hit_proc', id: 'zap', label: 'Zap', damageType: 'bullet', trigger: 'bullet', amount: { const: 1 }, procChancePct: null, cooldown: null, extraTargets: null } as DamageProfile,
      ],
    });
    const z = (damage: BuildType) => fightDamage(ds, build('hero_haze', { abilities: [...dagger], items: ['upgrade_zone'] }), 10, damage);
    const any = z('any');
    expect(any.bySource['ability_sleep_dagger.beam']).toBe(0);
    expect(any.bySource.weapon).toBeCloseTo(HAZE_DPS * (1.2 * 1.5 + 3.8), 9);
    expect(any.bySource['upgrade_zone.zap']).toBeCloseTo(HPS * (1.2 * 1.5 + 3.8), 9);
    expect(any.bySource['upgrade_zone.area']).toBeCloseTo(20, 9);
    sums(any);
    const sp = z('spirit');
    expect(sp.bySource['ability_sleep_dagger.beam']).toBeCloseTo(30, 9);
    expect(sp.bySource.weapon).toBeCloseTo(HAZE_DPS * fireSec(7), 9);
    expect(sp.bySource['upgrade_zone.zap']).toBeCloseTo(HPS * fireSec(7), 9);
    expect(sp.spirit).toBeCloseTo(50, 9);
    sums(sp);
  });
});

describe('M49 with M42 zone blending', () => {
  const ZONE = 'item.upgrade_zone.in_area';
  /** The ground test's zone item: a zone toggle (20% bullet shred while on), a 10 dps zone DoT, a 1-per-bullet proc; cooldown 30. */
  function zoned(ds: Dataset): Dataset {
    const toggle: ConditionDef = { kind: 'toggle', id: ZONE, label: 'Target stands in the area', default: true, zone: true };
    const shred: Modifier = { id: 'shred', stat: 'bullet_resist_shred', target: 'enemy', value: { const: 20 }, scope: 'weapon', condition: ZONE, minTier: 0, citation: null, assumptions: [], approximate: false };
    return addItem(ds, 'upgrade_zone', {
      slot: 'weapon', activation: 'active',
      props: { AbilityCooldown: P('AbilityCooldown', 30) },
      conditions: [toggle], modifiers: [shred],
      damage: [
        { ...common, kind: 'dot', id: 'area', label: 'Area', damageType: 'spirit', dps: { const: 10 }, duration: { const: 5 }, tickInterval: { const: 0.5 }, zone: true },
        { ...common, kind: 'on_hit_proc', id: 'zap', label: 'Zap', damageType: 'bullet', trigger: 'bullet', amount: { const: 1 }, procChancePct: null, cooldown: null, extraTargets: null } as DamageProfile,
      ],
    });
  }
  const zrun = (ds: Dataset, stay: number) => fightDamage(ds, build('hero_haze', { abilities: [...dagger], items: ['upgrade_zone'], combat: { groundStaySeconds: stay } }), 10, 'spirit');
  it('W-C11 a 2 s channel and a 1.5 s zone at t = 0: no firing while covered, 5.25 s after', () => {
    const r = zrun(zoned(channelHaze({ duration: 2, cooldown: 30 })), 1.5);
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * fireSec(8), 9);
    expect(r.bySource['upgrade_zone.zap']).toBeCloseTo(HPS * fireSec(8), 9);
    expect(r.bySource['upgrade_zone.area']).toBeCloseTo(20, 9);
    expect(r.bySource['ability_sleep_dagger.beam']).toBeCloseTo(20, 9);
    sums(r);
  });
  it('W-C12 a 3 s stay: covered [0, 3) holds 1 s of firing (2..3), the rest 4.25 s', () => {
    // fire in [0, 3) = fireSec(1) − 0 = 1; total fireSec(8) = 5.25. weapon = HAZE_DPS × (1.2 × 1 + 4.25)
    const r = zrun(zoned(channelHaze({ duration: 2, cooldown: 30 })), 3);
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * (1.2 * fireSec(1) + fireSec(8) - fireSec(1)), 9);
    expect(r.bySource['upgrade_zone.zap']).toBeCloseTo(HPS * (1.2 * fireSec(1) + fireSec(8) - fireSec(1)), 9);
    sums(r);
  });
});

/**
 * No channel row: bit for bit the fight before M49. The goldens are the values commit f494a7a's `fightDamage` returns (same
 * inputs, read with `toBe`).
 */
describe('M49 no channel rows: unchanged', () => {
  const zoneDs = (): Dataset => {
    const ZONE = 'item.upgrade_zone.in_area';
    const toggle: ConditionDef = { kind: 'toggle', id: ZONE, label: 'Target stands in the area', default: true, zone: true };
    const shred: Modifier = { id: 'shred', stat: 'bullet_resist_shred', target: 'enemy', value: { const: 20 }, scope: 'weapon', condition: ZONE, minTier: 0, citation: null, assumptions: [], approximate: false };
    return addItem(channelHaze({ duration: 2, cooldown: 4, channel: false }), 'upgrade_zone', {
      slot: 'weapon', activation: 'active', props: { AbilityCooldown: P('AbilityCooldown', 6) }, conditions: [toggle], modifiers: [shred],
      damage: [
        { ...common, kind: 'dot', id: 'area', label: 'Area', damageType: 'spirit', dps: { const: 10 }, duration: { const: 5 }, tickInterval: { const: 0.5 }, zone: true },
        { ...common, kind: 'on_hit_proc', id: 'zap', label: 'Zap', damageType: 'bullet', trigger: 'bullet', amount: { const: 1 }, procChancePct: null, cooldown: null, extraTargets: null } as DamageProfile,
      ],
    });
  };
  const cases: Array<[string, () => Dataset, Partial<BuildInputDraft>, number]> = [
    ['weapon only', makeFixture, { abilities: [...locked], items: [] }, 10],
    ['dagger + Tesla, 10 s', makeFixture, { abilities: [...dagger], items: ['upgrade_chain_lightning'] }, 10],
    ['dagger + Tesla, 3 s', makeFixture, { abilities: [...dagger], items: ['upgrade_chain_lightning'] }, 3],
    ['dagger + Tesla, 30 s', makeFixture, { abilities: [...dagger], items: ['upgrade_chain_lightning'] }, 30],
    ['unmarked dot + Tesla', () => channelHaze({ duration: 2, cooldown: 4, channel: false }), { abilities: [...dagger], items: ['upgrade_chain_lightning'] }, 10],
    ['zone blending, stay 1.5', zoneDs, { abilities: [...dagger], items: ['upgrade_zone'] }, 10],
    ['zone blending, stay 3', zoneDs, { abilities: [...dagger], items: ['upgrade_zone'], combat: { groundStaySeconds: 3 } }, 10],
  ];
  const GOLDEN: Record<string, Record<string, number>> = {
    "weapon only": { weapon: 265.50449639999994, __total: 265.50449639999994 },
    "dagger + Tesla, 10 s": { weapon: 289.39990107599994, "ability_sleep_dagger.hit": 65, "upgrade_chain_lightning.shock": 249.85689299999993, __total: 604.2567940759999 },
    "dagger + Tesla, 3 s": { weapon: 143.335, "ability_sleep_dagger.hit": 65, "upgrade_chain_lightning.shock": 123.75, __total: 332.08500000000004 },
    "dagger + Tesla, 30 s": { weapon: 868.1997032280001, "ability_sleep_dagger.hit": 65, "upgrade_chain_lightning.shock": 749.570679, __total: 1682.770382228 },
    "unmarked dot + Tesla": { weapon: 289.39990107599994, "ability_sleep_dagger.beam": 60, "upgrade_chain_lightning.shock": 249.85689299999993, __total: 599.2567940759999 },
    "zone blending, stay 1.5": { weapon: 295.5616091999999, "ability_sleep_dagger.beam": 60, "upgrade_zone.area": 40, "upgrade_zone.zap": 56.19041999999999, __total: 451.7520291999999 },
    "zone blending, stay 3": { weapon: 307.8350091599999, "ability_sleep_dagger.beam": 60, "upgrade_zone.area": 70, "upgrade_zone.zap": 58.52376599999999, __total: 496.3587751599999 },
  };
  for (const [name, ds, o, T] of cases) {
    it(`${name}`, () => {
      const r = fightDamage(ds(), build('hero_haze', o), T);
      const g = GOLDEN[name];
      expect(g).toBeDefined();
      expect(r.bySource).toEqual(Object.fromEntries(Object.entries(g!).filter(([k]) => k !== '__total')));
      expect(r.total).toBe(g!.__total);
    });
  }
  it.skipIf(!hasDataset)('live dataset: with every channel ability locked, stripping `channel` from the data changes nothing', () => {
    const live = loadDataset();
    const stripped = JSON.parse(JSON.stringify(live)) as Dataset;
    for (const a of stripped.abilities) for (const p of a.damage as DamageProfile[]) delete (p as { channel?: unknown }).channel;
    const marked = new Set(live.abilities.filter((a) => (a.damage as DamageProfile[]).some((p) => 'channel' in p && p.channel !== undefined)).map((a) => a.key));
    for (const h of live.heroes) {
      const abilities = h.abilityKeys.map((k) => (marked.has(k) ? 'locked' : 3)) as BuildInputDraft['abilities'];
      const input = build(h.key, { abilities, items: [] });
      expect(fightDamage(live, input, 10)).toEqual(fightDamage(stripped, input, 10));
    }
  });
});
