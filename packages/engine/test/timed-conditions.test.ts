/**
 * Ability pass Stage 3, Task 3 (M57): timed conditions. A buff or debuff that lasts `lasts` seconds after each cast of its ability
 * counts weighted by the share of time it is up: the steady share min(1, lasts / cooldown) in `computeBuild` (and everything read
 * from it), the fight share (covered seconds of the merged windows [cast, cast + lasts) in [0, T)) in `fightDamage`.
 * Hand-computed on the Haze fixture (5.26 per bullet; weapon % multiplies the bullet, so a weapon-only fight scales exactly).
 */
import { describe, expect, it } from 'vitest';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { fightDamage, laneTrade } from '../src/index.ts';
import { build } from './helpers.ts';
import { COND, KEY, P, addItem, dagger, mod, run, timedHaze } from './timed-helpers.ts';

const fight = (ds: ReturnType<typeof makeFixture>, T = 10, conditions: Record<string, boolean | number> = {}) =>
  fightDamage(ds, build('hero_haze', { abilities: dagger, conditions }), T).total;

describe('steady share (computeBuild, the stat panel, sustained figures): min(1, lasts / cooldown)', () => {
  it('cooldown 8, lasts 3: a 20% weapon buff counts 20 × 0.375, and the trace shows the share', () => {
    const r = run(timedHaze({ cooldown: 8, lasts: 3, modifiers: [mod('b', 'weapon_damage_pct', 20)] }));
    expect(r.stats.weapon_damage_pct.value).toBeCloseTo(7.5, 12);
    const step = r.stats.weapon_damage_pct.trace.find((t) => t.sourceKey === KEY)!;
    expect(step.label).toMatch(/0\.375/);
    expect(step.label).toMatch(/M57/);
    // the weapon DPS follows the stat: bullet × (1 + 7.5%)
    const plain = run(timedHaze({ cooldown: 8, lasts: 3, modifiers: [] }));
    expect(r.summary.weaponSustainedDps / plain.summary.weaponSustainedDps).toBeCloseTo(1.075, 12);
  });
  it('lasts at or above the cooldown caps the share at 1; no cooldown at all is share 1; off contributes nothing', () => {
    const buff = [mod('b', 'weapon_damage_pct', 20)];
    expect(run(timedHaze({ cooldown: 8, lasts: 12, modifiers: buff })).stats.weapon_damage_pct.value).toBeCloseTo(20, 12);
    expect(run(timedHaze({ cooldown: 8, lasts: 8, modifiers: buff })).stats.weapon_damage_pct.value).toBeCloseTo(20, 12);
    expect(run(timedHaze({ lasts: 3, modifiers: buff })).stats.weapon_damage_pct.value).toBeCloseTo(20, 12);
    const off = timedHaze({ cooldown: 8, lasts: 3, modifiers: buff });
    expect(run(off, { conditions: { [COND]: false } }).stats.weapon_damage_pct.value).toBe(0);
    expect(run(timedHaze({ cooldown: 8, lasts: 3, default: false, modifiers: buff })).stats.weapon_damage_pct.value).toBe(0);
  });
  it('a timed stacks condition: value × stacks × share (3 stacks of 5 for 4 s every 8 s = 7.5)', () => {
    const r = run(timedHaze({ cooldown: 8, lasts: 4, stacks: { max: 5, default: 3 }, modifiers: [mod('s', 'weapon_damage_pct', 5)] }));
    expect(r.stats.weapon_damage_pct.value).toBeCloseTo(7.5, 12);
    expect(r.stats.weapon_damage_pct.trace.find((t) => t.sourceKey === KEY)!.label).toMatch(/3 stacks/);
  });
  it('an enemy debuff and flat spirit power are weighted the same way', () => {
    const r = run(timedHaze({ cooldown: 8, lasts: 3, modifiers: [mod('a', 'amp_additive', 10, { target: 'enemy' }), mod('sp', 'spirit_power', 20)] }));
    expect(r.stats.amp_additive.value).toBeCloseTo(3.75, 12);
    expect(r.stats.spirit_power.value).toBeCloseTo(7.5, 12);
  });
  it('lasts resolves with the build\'s stats: a duration scale reads ability duration % (3 s × 2 = 6 s of 8 s = 0.75)', () => {
    const ds = addItem(timedHaze({ cooldown: 8, lasts: 3, lastsDurationScale: true, modifiers: [mod('b', 'weapon_damage_pct', 20)] }), 'upgrade_duration', {
      modifiers: [{ id: 'd', stat: 'ability_duration_pct', target: 'self', value: { const: 100 }, scope: 'all', condition: null, minTier: 0, citation: null, assumptions: [], approximate: false } as never],
    });
    expect(run(ds, { items: ['upgrade_duration'] }).stats.weapon_damage_pct.value).toBeCloseTo(15, 12);
    expect(run(ds).stats.weapon_damage_pct.value).toBeCloseTo(7.5, 12);
  });
  it('the cooldown reads the ability\'s resolved cooldown (cooldown reduction shortens it: 8 s × (1 − 25%) = 6 s, share 0.5)', () => {
    const ds = timedHaze({ cooldown: 8, lasts: 3, modifiers: [mod('b', 'weapon_damage_pct', 20)] });
    ds.abilities[0]!.props.AbilityCooldown = P('AbilityCooldown', 8, [{ type: 'cooldown', coef: 1 }]);
    addItem(ds, 'upgrade_cdr', { modifiers: [{ id: 'c', stat: 'ability_cooldown_pct', target: 'self', value: { const: 25 }, scope: 'all', condition: null, minTier: 0, citation: null, assumptions: [], approximate: false } as never] });
    expect(run(ds, { items: ['upgrade_cdr'] }).stats.weapon_damage_pct.value).toBeCloseTo(10, 12);
  });
  it('a timed spirit power buff does not move its own window (the share is read before it is added)', () => {
    const r = run(timedHaze({ cooldown: 8, lasts: 3, modifiers: [mod('sp', 'spirit_power', 40)] }), { boons: 0 });
    expect(r.stats.spirit_power.value).toBeCloseTo(15, 12);
  });
});

describe('fight share (fightDamage): covered seconds of the merged windows [cast, cast + lasts) in [0, T)', () => {
  const weaponBuff = (o: Parameters<typeof timedHaze>[0]) => timedHaze({ modifiers: [mod('b', 'weapon_damage_pct', 20)], ...o });
  // the plain weapon-only fight at the same T
  const plain = (T: number) => fightDamage(timedHaze({ cooldown: 8, lasts: 3 }), build('hero_haze', { abilities: dagger }), T).total;
  it('one cast in the window: cd 30, lasts 4, T = 10: share 0.4, so the total is × (1 + 20% × 0.4)', () => {
    expect(fight(weaponBuff({ cooldown: 30, lasts: 4 })) / plain(10)).toBeCloseTo(1.08, 12);
  });
  it('two casts, windows [0, 3) and [8, 10): covered 3 + 2 = 5 of 10, share 0.5 (the second window is cut by the end)', () => {
    expect(fight(weaponBuff({ cooldown: 8, lasts: 3 })) / plain(10)).toBeCloseTo(1.1, 12);
  });
  it('the fight share differs from the steady share (steady 3 / 8 = 0.375, fight 0.5)', () => {
    const r = run(weaponBuff({ cooldown: 8, lasts: 3 }));
    expect(r.stats.weapon_damage_pct.value).toBeCloseTo(7.5, 12);
  });
  it('overlapping windows count once: cd 6, lasts 7 tile the fight (share 1, not 7 × 2 / 10)', () => {
    expect(fight(weaponBuff({ cooldown: 6, lasts: 7 }), 10) / plain(10)).toBeCloseTo(1.2, 12);
  });
  it('a charged ability (2 charges, 1 s apart, cd 10: casts at 0, 1, 10, 20): windows [0, 3) and [1, 4) merge', () => {
    // T = 25, lasts 3: [0, 4) + [10, 13) + [20, 23) = 10 s of 25 (an unmerged sum would be 12)
    expect(fight(weaponBuff({ cooldown: 10, lasts: 3, charges: { count: 2, gap: 1 } }), 25) / plain(25)).toBeCloseTo(1 + 0.2 * (10 / 25), 12);
  });
  it('a window longer than the fight: lasts 40, cd 50, T = 10: share 1', () => {
    expect(fight(weaponBuff({ cooldown: 50, lasts: 40 })) / plain(10)).toBeCloseTo(1.2, 12);
  });
  it('a timed stacks condition: 2 stacks of 5% over a 0.5 fight share = + 5%', () => {
    const ds = timedHaze({ cooldown: 8, lasts: 3, stacks: { max: 5, default: 2 }, modifiers: [mod('s', 'weapon_damage_pct', 5)] });
    expect(fight(ds) / plain(10)).toBeCloseTo(1.05, 12);
  });
  it('the timed buff off adds nothing in a fight; an untimed buff counts in full', () => {
    expect(fight(weaponBuff({ cooldown: 8, lasts: 3 }), 10, { [COND]: false }) / plain(10)).toBeCloseTo(1, 12);
    const untimed = timedHaze({ cooldown: 8, lasts: 3, modifiers: [mod('b', 'weapon_damage_pct', 20, { condition: null })] });
    expect(fight(untimed) / plain(10)).toBeCloseTo(1.2, 12);
  });
  it('T = 0 and a stat panel read agree with the model: a zero-length fight is 0', () => {
    expect(fight(weaponBuff({ cooldown: 8, lasts: 3 }), 0)).toBe(0);
  });
});

describe('lane mode: an ability debuff gated by a timed condition is weighted once (its steady share), an untimed one stays at full value', () => {
  const youIn = build('hero_haze', { abilities: dagger });
  const enemyIn = build('hero_haze', { abilities: ['locked', 'locked', 'locked', 'locked'] });
  const cut = (ds: ReturnType<typeof makeFixture>) => laneTrade(ds, { you: { input: youIn, heavyMeleePer10s: 0 }, partner: null, enemies: [{ input: enemyIn, heavyMeleePer10s: 0 }], windowSeconds: 10, noCross: new Set() });
  it('enemy weapon damage -30% for 4 s every 8 s: the cut on the enemy is 30 × 0.5 = 15, not 30 × 0.5 × 0.5', () => {
    const timed = timedHaze({ cooldown: 8, lasts: 4, modifiers: [mod('w', 'enemy_weapon_damage_pct', -30, { target: 'enemy' })] });
    expect(cut(timed).fromEnemy[0]!.weaponCutPct).toBeCloseTo(15, 12);
  });
  it('untimed: the full 30; a fire rate debuff the same way', () => {
    const untimed = timedHaze({ cooldown: 8, lasts: 4, modifiers: [mod('w', 'enemy_weapon_damage_pct', -30, { target: 'enemy', condition: null }), mod('f', 'enemy_fire_rate_pct', -20, { target: 'enemy', condition: null })] });
    const r = cut(untimed);
    expect(r.fromEnemy[0]!.weaponCutPct).toBeCloseTo(30, 12);
    expect(r.fromEnemy[0]!.fireRateCutPct).toBeCloseTo(20, 12);
    const timedBoth = timedHaze({ cooldown: 8, lasts: 4, modifiers: [mod('f', 'enemy_fire_rate_pct', -20, { target: 'enemy' })] });
    expect(cut(timedBoth).fromEnemy[0]!.fireRateCutPct).toBeCloseTo(10, 12);
  });
});
