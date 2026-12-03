/**
 * Ability pass Stage 3, Task 4 (AE9, G15 to G17): a build-up with a per-target cooldown (M59), stacks that build per bullet hit
 * (M60), and a `cooldown`-scaled damage input (the engine's A14 branch, read by Card Trick's `CardResourceGenPctScale`).
 * Every figure is hand-computed from the synthetic Haze (9.5238 hits/s, clip 25, so one magazine is 25 / 9.5238 = 2.625 s, reload 2.35 s).
 */
import { describe, expect, it } from 'vitest';
import type { BuildInputDraft, ConditionDef, DamageProfile, Dataset } from '@dbm/schema';
import { computeBuild, fightDamage, measure } from '../src/index.ts';
import { build } from './helpers.ts';
import { COND, HPS, KEY, P, addItem, common, dagger, fireSec, instant, mod, timedHaze } from './timed-helpers.ts';

const meter = (o: Record<string, unknown> = {}): DamageProfile => ({
  ...common, id: 'meter', kind: 'build_up', label: 'Meter', damageType: 'spirit', trigger: 'bullet', perHitPct: { const: 20 }, onTrigger: 'bite', ...o,
}) as DamageProfile;
const bite = (): DamageProfile => instant('bite', 40);
const withMeter = (o: Record<string, unknown>, extraProps: Record<string, ReturnType<typeof P>> = {}): Dataset => timedHaze({ damage: [meter(o), bite()], extraProps });
const input = (o: Partial<BuildInputDraft> = {}): BuildInputDraft => build('hero_haze', { abilities: dagger, ...o });
const bySource = (ds: Dataset, seconds: number, o: Partial<BuildInputDraft> = {}) => fightDamage(ds, input(o), seconds, 'any').bySource[`${KEY}.meter`]!;
const row = (ds: Dataset, o: Partial<BuildInputDraft> = {}) => computeBuild(ds, input(o)).sources.find((s) => s.id === `${KEY}.meter`)!;

describe('a build-up with a per-target cooldown: the weapon measure (M59)', () => {
  it('limited by its cooldown: rate = min(hits per second / shots, 1 / cooldown) = 0.1 per second, so 4 per second at a 40 hit', () => {
    // 20% per hit: 5 shots; 9.5238 / 5 = 1.905 triggers per second without a cooldown; a 10 s cooldown allows 0.1
    const ds = withMeter({ cooldown: { prop: 'Cd' } }, { Cd: P('Cd', 10) });
    const r = computeBuild(ds, input());
    expect(r.summary.procDps).toBeCloseTo(0.1 * 40, 9);
    expect(r.summary.procSustainedDps).toBeCloseTo(0.1 * 40, 9);
    expect(row(ds).shotsToTrigger).toBe(5);
    expect(measure(ds, input(), { kind: 'weapon' })).toBeCloseTo(measure(timedHaze({}), input(), { kind: 'weapon' }) + 4, 9);
  });
  it('not limited when the cooldown is shorter than the refill: the same as no cooldown (0.2 s allows 5 per second, the meter 1.905)', () => {
    const slow = withMeter({ cooldown: { prop: 'Cd' } }, { Cd: P('Cd', 0.2) });
    const none = withMeter({});
    expect(computeBuild(slow, input()).summary.procDps).toBeCloseTo((HPS / 5) * 40, 9);
    expect(computeBuild(slow, input()).summary.procDps).toBeCloseTo(computeBuild(none, input()).summary.procDps, 9);
    expect(computeBuild(slow, input()).summary.procSustainedDps).toBeCloseTo(computeBuild(none, input()).summary.procSustainedDps, 9);
  });
  it('a null cooldown and a cooldown of 0 are no cooldown', () => {
    const none = computeBuild(withMeter({}), input()).summary.procDps;
    expect(computeBuild(withMeter({ cooldown: null }), input()).summary.procDps).toBeCloseTo(none, 9);
    expect(computeBuild(withMeter({ cooldown: { const: 0 } }), input()).summary.procDps).toBeCloseTo(none, 9);
  });
  it('the cooldown is not cut by ability cooldown reduction unless its prop carries a cooldown scale (A14)', () => {
    const plain = withMeter({ cooldown: { prop: 'Cd' } }, { Cd: P('Cd', 10) });
    const scaled = withMeter({ cooldown: { prop: 'Cd' } }, { Cd: P('Cd', 10, [{ type: 'cooldown', coef: 1 }]) });
    for (const ds of [plain, scaled]) addItem(ds, 'cdr_item', { modifiers: [mod('cdr', 'ability_cooldown_pct', 50, { condition: null })] });
    const items = ['cdr_item'];
    expect(computeBuild(plain, input({ items })).summary.procDps).toBeCloseTo(0.1 * 40, 9); // 10 s whatever the reduction
    expect(computeBuild(scaled, input({ items })).summary.procDps).toBeCloseTo((1 / 5) * 40, 9); // 10 s × (1 − 50/100) = 5 s
    expect(computeBuild(scaled, input()).summary.procDps).toBeCloseTo(0.1 * 40, 9);
  });
});

describe('a build-up with a per-target cooldown: the fight (M59)', () => {
  // 20% per hit: 5 shots, a full meter after 5 / 9.5238 = 0.525 s of firing; cooldown 2 s
  const ds = withMeter({ cooldown: { prop: 'Cd' } }, { Cd: P('Cd', 2) });
  const F = 5 / HPS;
  it('the first trigger comes when the meter first fills (0.525 s), the second no sooner than the cooldown after it (2.525 s)', () => {
    expect(bySource(ds, F - 0.01)).toBe(0);
    expect(bySource(ds, F + 0.01)).toBeCloseTo(40, 9);
    expect(bySource(ds, 2 + F - 0.01)).toBeCloseTo(40, 9);
    expect(bySource(ds, 2 + F + 0.01)).toBeCloseTo(80, 9);
  });
  it('the refill is firing time: the third trigger needs 0.525 s more firing after the second, so it waits out the reload (5.40 s, not 4.525 s)', () => {
    // the second trigger (2.525 s) is 2.525 s into the firing clock; the third needs the clock at 3.05 s: the first magazine gives
    // 2.625 s, so 0.425 s more of the second magazine (it starts at 4.975 s): 5.40 s. Then the cooldown end 7.40 s (inside the
    // magazine, which runs to 7.6 s), then the cooldown end 9.40 s is in the second reload and the meter (0.525 s of firing after 7.40 s, 5.05 s on the clock) is full
    // only at 5.575 s, 0.325 s into the third magazine (9.95 s): 10.275 s, past the end. Four triggers.
    expect(bySource(ds, 5.39)).toBeCloseTo(80, 9);
    expect(bySource(ds, 5.41)).toBeCloseTo(120, 9);
    expect(bySource(ds, 7.39)).toBeCloseTo(120, 9);
    expect(bySource(ds, 7.41)).toBeCloseTo(160, 9);
    expect(bySource(ds, 9.99)).toBeCloseTo(160, 9);
    const f = fightDamage(ds, input(), 10, 'any');
    expect(f.bySource[`${KEY}.meter`]).toBeCloseTo(4 * 40, 9);
    expect(f.bySource[`${KEY}.bite`]).toBeUndefined(); // counted through the build-up, not a cast
    expect(f.gun).toBeCloseTo(f.bySource.weapon! + 160, 9); // delivered as gun, as a bullet row
    expect(f.abilities).toBe(0);
  });
  it('10 s with a 4 s cooldown: three bites of 40 at 0.525 s, 4.975 s (the cooldown end 4.525 s is in the reload) and 9.95 s (8.975 s is in the second reload)', () => {
    expect(bySource(withMeter({ cooldown: { const: 4 } }), 10)).toBeCloseTo(120, 9);
    // the same row without a cooldown is a rate over firing seconds (M38), unchanged by this task
    const none = fightDamage(withMeter({}), input(), 10, 'any').bySource[`${KEY}.meter`]!;
    expect(none).toBeCloseTo(fireSec(10) * (HPS / 5) * 40, 9);
  });
  it('a meter that fills slower than the cooldown is limited by the refill, on the firing clock: reloads do not fill it', () => {
    // 25% per hit: 4 shots, 0.42 s of firing per trigger; a 0.1 s cooldown never binds. 10 s holds 5.3 s of firing (two magazines
    // and 0.05 s of a third), so triggers at firing seconds 0.42 k <= 5.3: k = 1..12. The 7th is at 2.94 s of firing, the second
    // magazine's 0.315 s, wall 2.625 + 2.35 + 0.315 = 5.29 s.
    const fast = withMeter({ perHitPct: { const: 25 }, cooldown: { const: 0.1 } });
    expect(bySource(fast, 10)).toBeCloseTo(12 * 40, 9);
    expect(bySource(fast, 5.285)).toBeCloseTo(6 * 40, 9);
    expect(bySource(fast, 5.295)).toBeCloseTo(7 * 40, 9);
  });
  it('the meter fills during the cooldown: with a fast meter the next trigger comes at the cooldown end, at the next hit if not firing', () => {
    // 100% per hit: one hit (0.105 s of firing) fills the meter; a 1 s cooldown. Triggers at 0.105, 1.105 and 2.105 s. The next cooldown
    // end, 3.105 s, falls in the reload (2.625 to 4.975 s): the meter is full (it filled during the cooldown) but a trigger needs a
    // hit, so it fires when firing resumes, at 4.975 s. Then 5.975 and 6.975; the next end, 7.975, is in the second reload
    // (7.6 to 9.95 s): the trigger comes at 9.95 s. Seven in 10 s.
    const one = withMeter({ perHitPct: { const: 100 }, cooldown: { const: 1 } });
    const hit = 1 / HPS;
    expect(bySource(one, hit - 0.001)).toBe(0);
    expect(bySource(one, hit + 0.001)).toBeCloseTo(40, 9);
    expect(bySource(one, 1 + hit - 0.001)).toBeCloseTo(40, 9);
    expect(bySource(one, 1 + hit + 0.001)).toBeCloseTo(80, 9);
    expect(bySource(one, 2 + hit + 0.001)).toBeCloseTo(120, 9);
    expect(bySource(one, 4.9)).toBeCloseTo(120, 9); // nothing fires in the reload
    expect(bySource(one, 4.98)).toBeCloseTo(160, 9);
    expect(bySource(one, 10)).toBeCloseTo(7 * 40, 9);
  });
  it('a cooldown longer than the fight: one trigger, the first', () => {
    expect(bySource(withMeter({ cooldown: { const: 50 } }), 30)).toBeCloseTo(40, 9);
  });
  it('a triggered DoT counts the ticks that land before the end of the fight, as a cast does', () => {
    const dot = { ...common, id: 'bite', kind: 'dot', label: 'Bite', damageType: 'spirit', dps: { const: 10 }, duration: { const: 5 }, tickInterval: null } as DamageProfile;
    const d = timedHaze({ damage: [meter({ cooldown: { const: 3 } }), dot] });
    // trigger at 0.525 (5 / 9.5238); a 5 s effect: 50 in full. A24: no re-trigger while it runs, so the spacing is 5 s, not the 3 s
    // cooldown: the second at 5.525 s (in the second magazine) has 4.475 s of its 5 s before the end: 44.75
    const t2 = 5 / HPS + 5;
    expect(bySource(d, 10)).toBeCloseTo(50 + 10 * (10 - t2), 6);
  });
});

describe('stacks per bullet hit (M60)', () => {
  const STACKS = 'ability.ability_sleep_dagger.fix';
  const stacksHaze = (ramp: Record<string, unknown>, extra: { max?: number; value?: number } = {}): Dataset => {
    const ds = timedHaze({ modifiers: [mod('fix', 'flat_weapon_damage', extra.value ?? 0.2, { condition: STACKS })], extraProps: {} });
    ds.abilities[0]!.conditions = [{ kind: 'stacks', id: STACKS, label: 'Fixation', max: { const: extra.max ?? 40 }, default: 0, ramp: { cap: { const: extra.max ?? 40 }, ...ramp } } as ConditionDef];
    return ds;
  };
  const fight = (ds: Dataset, o: Partial<BuildInputDraft> = {}) => fightDamage(ds, input(o), 10, 'any').total;
  // the conditions record takes whole stack counts, and the fight's damage is linear in the stack count: read it at 0 and 1 stacks and
  // interpolate to a fractional average
  const withStacks = (ds: Dataset, n: number, o: Partial<BuildInputDraft> = {}) => {
    const at = (k: number) => fight(ds, { ...o, conditions: { [STACKS]: k, ...(o.conditions ?? {}) } });
    return at(0) + (at(1) - at(0)) * n;
  };
  /** M38's average of a ramp over a window of `fire` seconds at `perSecond` to a cap. */
  const avg = (fire: number, perSecond: number, cap: number) => {
    const tMax = cap / perSecond;
    return fire <= tMax ? (perSecond * fire) / 2 : cap - (cap * tMax) / (2 * fire);
  };
  const FIRE = fireSec(10); // 5.3 s of firing in 10 s

  it('one stack per hit reaches the cap of 40 after 4.2 s of firing (mid-fight, in the second magazine); the fight uses its firing-time average', () => {
    const ds = stacksHaze({ perHit: { const: 1 } });
    const k = HPS; // hits per second, no headshots
    expect(40 / k).toBeCloseTo(4.2, 3);
    const expected = avg(FIRE, k, 40); // 24.15 stacks
    expect(expected).toBeCloseTo(24.1509, 3);
    expect(fight(ds)).toBeCloseTo(withStacks(ds, expected), 6);
    // the bonus is flat weapon damage: 0.2 per stack on every bullet
    const base = fight(stacksHaze({ perHit: { const: 1 } }, { value: 0 }));
    expect(fight(ds) - base).toBeCloseTo(0.2 * expected * HPS * FIRE, 6);
  });
  it('a 4 s window never reaches the cap: the average is rate × firing seconds / 2 over the firing seconds, not the wall seconds', () => {
    const ds = stacksHaze({ perHit: { const: 1 } });
    const fire4 = fireSec(4); // 2.625 s of the first magazine, then the reload
    const f = (o: Partial<BuildInputDraft>) => fightDamage(ds, input(o), 4, 'any').total;
    const lin = (n: number) => f({ conditions: { [STACKS]: 0 } }) + (f({ conditions: { [STACKS]: 1 } }) - f({ conditions: { [STACKS]: 0 } })) * n;
    expect(f({})).toBeCloseTo(lin((HPS * fire4) / 2), 6);
    expect((HPS * fire4) / 2).toBeCloseTo(12.5, 3); // the wall-time average would be 9.5238 × 4 / 2 = 19.05
  });
  it('a headshot bonus at a 50% headshot rate: (1 + 2 × 0.5) = 2 stacks per hit, the cap in 2.1 s of firing', () => {
    const ds = stacksHaze({ perHit: { const: 1 }, headshotBonus: { const: 2 } });
    const hs = { combat: { headshotRate: 0.5 } } as Partial<BuildInputDraft>;
    const expected = avg(FIRE, 2 * HPS, 40);
    expect(expected).toBeCloseTo(32.0755, 3);
    expect(fight(ds, hs)).toBeCloseTo(withStacks(ds, expected, hs), 6);
    // no headshots: the bonus adds nothing, as the plain per-hit form
    expect(fight(ds)).toBeCloseTo(fight(stacksHaze({ perHit: { const: 1 } })), 9);
  });
  it('pellets as the engine counts them: three bullets per shot triple the hits; hitOnceAcrossAllBullets counts one', () => {
    const ds = stacksHaze({ perHit: { const: 1 } });
    ds.heroes[0]!.weapon.bulletsPerShot = 3;
    expect(fight(ds)).toBeCloseTo(withStacks(ds, avg(FIRE, 3 * HPS, 40)), 6);
    ds.heroes[0]!.weapon.hitOnceAcrossAllBullets = true;
    expect(fight(ds)).toBeCloseTo(withStacks(ds, avg(FIRE, HPS, 40)), 6);
  });
  it('a count the build sets wins over the ramp (M38); outside a fight the condition reads its default', () => {
    const ds = stacksHaze({ perHit: { const: 1 } });
    expect(fight(ds, { conditions: { [STACKS]: 10 } })).toBeCloseTo(withStacks(ds, 10), 9);
    const w = (n: number | undefined) => computeBuild(ds, input(n === undefined ? {} : { conditions: { [STACKS]: n } })).sources.find((s) => s.id === 'weapon')!.perHit.final;
    expect(w(undefined)).toBeCloseTo(5.26, 9); // default 0 stacks
    expect(w(10)).toBeCloseTo(5.26 + 2, 9);
  });
  it('the cap is limited to the condition\'s max, and a prop can be the per-hit value', () => {
    const ds = stacksHaze({ perHit: { prop: 'PerHit' } }, { max: 10 });
    ds.abilities[0]!.props.PerHit = P('PerHit', 2);
    ds.abilities[0]!.conditions[0] = { ...ds.abilities[0]!.conditions[0]!, ramp: { perHit: { prop: 'PerHit' }, cap: { const: 99 } } } as ConditionDef;
    expect(fight(ds)).toBeCloseTo(withStacks(ds, avg(FIRE, 2 * HPS, 10)), 6);
  });
});

describe('a cooldown-scaled damage input (A14): the value rises with cooldown reduction', () => {
  // Card Trick's shape: CardResourceGenPctScale 68 with a cooldown scale of -1, times 4 per hit, times 0.01, as a build-up's per-hit %
  const card = (): Dataset => {
    const perHit = { product: [{ prop: 'GenScale' }, { prop: 'PerHit' }, { const: 0.01 }] };
    return timedHaze({ damage: [meter({ perHitPct: perHit }), bite()], extraProps: { GenScale: P('GenScale', 68, [{ type: 'cooldown', coef: -1 }]), PerHit: P('PerHit', 4) } });
  };
  const withCdr = (ds: Dataset, pct: number): Dataset => addItem(ds, 'cdr_item', { modifiers: [mod('cdr', 'ability_cooldown_pct', pct, { condition: null })] });
  it('0% cooldown reduction: 68 × 4 × 0.01 = 2.72% per hit, 37 shots to a meter (36.76 up)', () => {
    const r = row(card());
    expect(r.trace[0]!.result).toBeCloseTo(2.72, 9);
    expect(r.shotsToTrigger).toBe(37);
  });
  it('30% cooldown reduction: the engine multiplies by 1 − (−1 × 30) / 100 = 1.3: 88.4 × 4 × 0.01 = 3.536% per hit, 29 shots', () => {
    const ds = withCdr(card(), 30);
    const r = row(ds, { items: ['cdr_item'] });
    expect(r.trace[0]!.result).toBeCloseTo(3.536, 9);
    expect(r.shotsToTrigger).toBe(29);
    expect(r.assumptions).toContain('A14');
    // and the weapon measure rate follows: hits per second / shots
    expect(computeBuild(ds, input({ items: ['cdr_item'] })).summary.procDps).toBeCloseTo((HPS / 29) * 40, 9);
    expect(computeBuild(card(), input()).summary.procDps).toBeCloseTo((HPS / 37) * 40, 9);
  });
});
