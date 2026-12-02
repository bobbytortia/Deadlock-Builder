import { describe, expect, it } from 'vitest';
import type { BuildInputDraft, Dataset, LaneHero, LaneTradeInput } from '@dbm/schema';
import { computeBuild, debuffUptime, fightDamage, heroAsTarget, laneTrade } from '../src/index.ts';
import { build, hasDataset, loadDataset } from './helpers.ts';

const ds = hasDataset ? loadDataset() : (undefined as never);
// Owning an item also buys its slot investment (M11); drop it so the only difference is who owns the item.
const noInvest: Dataset = hasDataset ? { ...ds, investment: { weapon: [], spirit: [], vitality: [] } } : (undefined as never);
const LOCKED = ['locked', 'locked', 'locked', 'locked'] as ['locked', 'locked', 'locked', 'locked'];
const ABIL = [0, 0, 0, 0] as [0, 0, 0, 0];
const HAZE = 'hero_haze';
const INFERNUS = 'hero_inferno';
const ABRAMS = 'hero_atlas';
const REBUTTAL = 'upgrade_melee_rebuttal';
const MYSTIC_VULN = 'upgrade_magic_vulnerability';
const RUSTED = 'upgrade_withering_whip';
const JUGGERNAUT = 'upgrade_juggernaut';
const NONE: ReadonlySet<string> = new Set();

const lh = (input: BuildInputDraft, heavyMeleePer10s = 1): LaneHero => ({ input, heavyMeleePer10s });
const lane = (o: Partial<LaneTradeInput> & Pick<LaneTradeInput, 'you' | 'enemies'>): LaneTradeInput => ({
  partner: null,
  windowSeconds: 10,
  noCross: NONE,
  ...o,
});

/** The victim as a target, built by hand from its computeBuild report (M41). */
function targetOf(d: Dataset, victim: BuildInputDraft) {
  const r = computeBuild(d, victim);
  const hero = d.heroes.find((h) => h.key === victim.heroKey)!;
  return {
    maxHealth: r.stats.maxHealth.value,
    currentHealthPct: 100,
    bulletResistPct: r.stats.bullet_resist.value,
    spiritResistPct: r.stats.spirit_resist.value,
    meleeResistPct: r.stats.melee_resist.value,
    critReductionPct: hero.base.critDamageReceivedPct,
  };
}

/** Dataset copy whose Rusted Barrel also cuts the enemy's fire rate by 32% (cooldown 16, duration 5 in the data). */
function withRustedFireRate(d: Dataset): Dataset {
  const c = JSON.parse(JSON.stringify(d)) as Dataset;
  const it = c.items.find((i) => i.key === RUSTED)!;
  // The ingested data now carries this modifier (gated by a toggle); replace it with the ungated -32 so the hand cases stay the same.
  const tpl = it.modifiers[0]!;
  it.modifiers = it.modifiers.filter((m) => m.stat !== 'enemy_fire_rate_pct');
  it.modifiers.push({ ...tpl, id: 'fire_rate_slow', condition: null, stat: 'enemy_fire_rate_pct', target: 'enemy', scope: 'all', value: { const: -32 } });
  return c;
}

describe('debuffUptime (M41)', () => {
  it('hand cases', () => {
    expect(debuffUptime(5, 16, 10)).toBeCloseTo(0.5, 12);
    expect(debuffUptime(5, 4, 10)).toBe(1);
    expect(debuffUptime(3, 4, 10)).toBeCloseTo((3 + 3 + 2) / 10, 12);
    expect(debuffUptime(5, 0, 10)).toBe(1);
  });
});

describe.skipIf(!hasDataset)('laneTrade (M41)', () => {
  it('1v1 weapon-only hand case', () => {
    const haze = build(HAZE, { boons: 0, abilities: LOCKED });
    const r = laneTrade(ds, lane({ you: lh(haze, 0), enemies: [lh(haze, 0)] }));
    const target = targetOf(ds, haze);
    const f = fightDamage(ds, { ...haze, target }, 10).total;
    expect(f).toBeGreaterThan(0);
    expect(r.yourMaxHealth).toBe(target.maxHealth);
    expect(r.toEnemy).toHaveLength(1);
    expect(r.toEnemy[0]!.maxHealth).toBe(target.maxHealth);
    expect(r.toEnemy[0]!.you.fight).toBeCloseTo(f, 9);
    expect(r.toEnemy[0]!.you.melee).toBe(0);
    expect(r.toEnemy[0]!.partner).toBeNull();
    expect(r.out).toBeCloseTo(f / target.maxHealth, 12);
    expect(r.in).toBeCloseTo(f / target.maxHealth, 12);
    expect(r.fromEnemy[0]).toMatchObject({ melee: 0, weaponCutPct: 0, fireRateCutPct: 0 });
    expect(r.trade).toBe(1);
  });

  it('heavy melee: per10s × T / 10 hits at the melee.heavy row against the target', () => {
    const inf = build(INFERNUS, { boons: 9, abilities: ABIL });
    const abrams = build(ABRAMS, { boons: 9, abilities: ABIL });
    const r = laneTrade(ds, lane({ you: lh(inf, 1), enemies: [lh(abrams, 3)], windowSeconds: 20 }));
    const heavy = computeBuild(ds, { ...abrams, target: targetOf(ds, inf) }).sources.find((s) => s.id === 'melee.heavy')!;
    expect(heavy.perHit.final).toBeGreaterThan(0);
    expect(r.fromEnemy[0]!.melee).toBeCloseTo(3 * (20 / 10) * heavy.perHit.final, 9);
    const mine = computeBuild(ds, { ...inf, target: targetOf(ds, abrams) }).sources.find((s) => s.id === 'melee.heavy')!;
    expect(r.toEnemy[0]!.you.melee).toBeCloseTo(1 * 2 * mine.perHit.final, 9);
  });

  it('melee resist cuts incoming melee', () => {
    const abrams = lh(build(ABRAMS, { boons: 9, abilities: ABIL }), 3);
    const bare = laneTrade(ds, lane({ you: lh(build(INFERNUS, { boons: 9, abilities: ABIL })), enemies: [abrams] }));
    const reb = laneTrade(ds, lane({ you: lh(build(INFERNUS, { boons: 9, abilities: ABIL, items: [REBUTTAL] })), enemies: [abrams] }));
    // M5/M8: melee takes 1 − combine(bullet, melee) = (1 − bullet)(1 − melee); bullet resist is unchanged, so the factor is 1 − melee
    const meleeResist = ds.items.find((i) => i.key === REBUTTAL)!.props.MeleeResistPercent!.value.base;
    expect(meleeResist).toBe(18);
    expect(bare.fromEnemy[0]!.melee).toBeGreaterThan(0);
    expect(reb.fromEnemy[0]!.melee / bare.fromEnemy[0]!.melee).toBeCloseTo(1 - meleeResist / 100, 12);
  });

  it('melee-heavy matters', () => {
    const inf = build(INFERNUS, { boons: 9, abilities: ABIL });
    const withReb = build(INFERNUS, { boons: 9, abilities: ABIL, items: [REBUTTAL] });
    const gain = (per10: number) => {
      const enemy = lh(build(ABRAMS, { boons: 9, abilities: ABIL }), per10);
      const a = laneTrade(ds, lane({ you: lh(inf), enemies: [enemy] })).trade;
      const b = laneTrade(ds, lane({ you: lh(withReb), enemies: [enemy] })).trade;
      return b / a - 1;
    };
    expect(gain(1)).toBeGreaterThan(0);
    expect(gain(3)).toBeGreaterThan(gain(1));
  });

  it('partner gets your shred', () => {
    const enemy = lh(build(HAZE, { boons: 9, abilities: ABIL }));
    const p = (items: string[]) => lh(build(INFERNUS, { boons: 9, abilities: ABIL, items }));
    const y = (items: string[]) => lh(build(HAZE, { boons: 9, abilities: ABIL, items }));
    const crossed = laneTrade(noInvest, lane({ you: y([MYSTIC_VULN]), partner: p([]), enemies: [enemy] }));
    const owned = laneTrade(noInvest, lane({ you: y([]), partner: p([MYSTIC_VULN]), enemies: [enemy] }));
    const none = laneTrade(noInvest, lane({ you: y([]), partner: p([]), enemies: [enemy] }));
    expect(crossed.toEnemy[0]!.partner!.fight).toBeCloseTo(owned.toEnemy[0]!.partner!.fight, 9);
    expect(crossed.toEnemy[0]!.partner!.fight).toBeGreaterThan(none.toEnemy[0]!.partner!.fight * 1.01);
    // and it crosses the other way: your damage with the partner's shred equals owning it
    expect(owned.toEnemy[0]!.you.fight).toBeCloseTo(crossed.toEnemy[0]!.you.fight, 9);
  });

  it('R4: a shred both teammates own counts once', () => {
    const enemy = lh(build(HAZE, { boons: 9, abilities: ABIL }));
    const p = (items: string[]) => lh(build(INFERNUS, { boons: 9, abilities: ABIL, items }));
    const y = (items: string[]) => lh(build(HAZE, { boons: 9, abilities: ABIL, items }));
    const both = laneTrade(noInvest, lane({ you: y([MYSTIC_VULN]), partner: p([MYSTIC_VULN]), enemies: [enemy] }));
    const partnerAlone = laneTrade(noInvest, lane({ you: y([]), partner: p([MYSTIC_VULN]), enemies: [enemy] }));
    const youAlone = laneTrade(noInvest, lane({ you: y([MYSTIC_VULN]), partner: p([]), enemies: [enemy] }));
    expect(both.toEnemy[0]!.partner!.fight).toBeCloseTo(partnerAlone.toEnemy[0]!.partner!.fight, 9);
    expect(both.toEnemy[0]!.you.fight).toBeCloseTo(youAlone.toEnemy[0]!.you.fight, 9);
    // the enemy side too: two enemies with the same shred
    const e = (items: string[]) => lh(build(ABRAMS, { boons: 9, abilities: ABIL, items }));
    const e1 = lh(build(INFERNUS, { boons: 9, abilities: ABIL, items: [MYSTIC_VULN] }));
    const eBoth = laneTrade(noInvest, lane({ you: y([]), enemies: [e1, e([MYSTIC_VULN])] }));
    const eOne = laneTrade(noInvest, lane({ you: y([]), enemies: [e1, e([])] }));
    expect(eBoth.fromEnemy[0]!.fight).toBeCloseTo(eOne.fromEnemy[0]!.fight, 9);
  });

  it('R4: an enemy-output debuff both teammates own counts once', () => {
    const d = withRustedFireRate(ds);
    const enemy = lh(build(ABRAMS, { boons: 9, abilities: ABIL }));
    const youRB = lh(build(INFERNUS, { boons: 9, abilities: ABIL, items: [RUSTED] }));
    const partnerRB = lh(build(HAZE, { boons: 9, abilities: ABIL, items: [RUSTED] }));
    const one = laneTrade(d, lane({ you: youRB, partner: lh(build(HAZE, { boons: 9, abilities: ABIL })), enemies: [enemy] }));
    const both = laneTrade(d, lane({ you: youRB, partner: partnerRB, enemies: [enemy] }));
    expect(one.fromEnemy[0]!.fireRateCutPct).toBeCloseTo(16, 12);
    expect(both.fromEnemy[0]!.fireRateCutPct).toBe(one.fromEnemy[0]!.fireRateCutPct);
    expect(both.fromEnemy[0]!.weaponCutPct).toBe(one.fromEnemy[0]!.weaponCutPct);
    expect(both.fromEnemy[0]!.fight).toBeCloseTo(one.fromEnemy[0]!.fight, 9);
    // equal values: the copy with the longer uptime counts (the partner's, with item cooldown %)
    const cdItem = d.items.find((i) => i.modifiers.some((m) => m.stat === 'item_cooldown_pct' && m.target === 'self' && m.condition === null && 'prop' in m.value))!;
    const cdMod = cdItem.modifiers.find((m) => m.stat === 'item_cooldown_pct')!;
    const pct = cdItem.props[(cdMod.value as { prop: string }).prop]!.value.base;
    const partnerFast = lh(build(HAZE, { boons: 9, abilities: ABIL, items: [RUSTED, cdItem.key] }));
    const fast = laneTrade(d, lane({ you: youRB, partner: partnerFast, enemies: [enemy], windowSeconds: 30 }));
    const up = Math.max(debuffUptime(5, 16, 30), debuffUptime(5, 16 * (1 - pct / 100), 30));
    expect(fast.fromEnemy[0]!.fireRateCutPct).toBeCloseTo(32 * up, 9);
  });

  it('noCross keeps an amp with its owner', () => {
    const enemy = lh(build(HAZE, { boons: 9, abilities: ABIL }));
    const partner = lh(build(INFERNUS, { boons: 9, abilities: ABIL }));
    const you = lh(build(HAZE, { boons: 9, abilities: ABIL, items: [REBUTTAL], conditions: { 'item.upgrade_melee_rebuttal.parry_buff': true } }));
    const crosses = laneTrade(ds, lane({ you, partner, enemies: [enemy] }));
    const kept = laneTrade(ds, lane({ you, partner, enemies: [enemy], noCross: new Set([REBUTTAL]) }));
    const noReb = laneTrade(ds, lane({ you: lh(build(HAZE, { boons: 9, abilities: ABIL })), partner, enemies: [enemy] }));
    expect(crosses.toEnemy[0]!.partner!.fight).toBeGreaterThan(noReb.toEnemy[0]!.partner!.fight * 1.01);
    expect(kept.toEnemy[0]!.partner!.fight).toBeCloseTo(noReb.toEnemy[0]!.partner!.fight, 9);
    expect(kept.toEnemy[0]!.partner!.melee).toBeCloseTo(noReb.toEnemy[0]!.partner!.melee, 9);
    // the owner keeps its own amp either way
    expect(kept.toEnemy[0]!.you.fight).toBeCloseTo(crosses.toEnemy[0]!.you.fight, 9);
  });

  it("final review I2: a partner's noCross enemy-output debuff (Juggernaut) does not cut the enemies' damage to you", () => {
    // A125: the enemies shoot only you, and Juggernaut slows only enemies that shoot its owner
    const NO_JUG: ReadonlySet<string> = new Set([JUGGERNAUT]);
    const enemy = lh(build(ABRAMS, { boons: 9, abilities: ABIL }));
    const bare = lh(build(HAZE, { boons: 9, abilities: ABIL }));
    const jug = lh(build(HAZE, { boons: 9, abilities: ABIL, items: [JUGGERNAUT] }));
    const partnerJug = laneTrade(ds, lane({ you: lh(build(INFERNUS, { boons: 9, abilities: ABIL })), partner: jug, enemies: [enemy], noCross: NO_JUG }));
    expect(partnerJug.fromEnemy[0]!.fireRateCutPct).toBe(0);
    // you owning it still cuts
    const youJug = laneTrade(ds, lane({ you: jug, partner: bare, enemies: [enemy], noCross: NO_JUG }));
    const slow = ds.items.find((i) => i.key === JUGGERNAUT)!.props.FireRateSlow!.value.base;
    expect(slow).toBeGreaterThan(0);
    expect(youJug.fromEnemy[0]!.fireRateCutPct).toBeCloseTo(slow, 12);
    // A129: your side shoots both enemies, so an enemy's Juggernaut still cuts your and your partner's damage
    const enemyJug = laneTrade(ds, lane({ you: bare, partner: bare, enemies: [jug], noCross: NO_JUG }));
    const enemyBare = laneTrade(ds, lane({ you: bare, partner: bare, enemies: [bare], noCross: NO_JUG }));
    expect(enemyJug.toEnemy[0]!.you.fight).toBeLessThan(enemyBare.toEnemy[0]!.you.fight);
    expect(enemyJug.toEnemy[0]!.partner!.fight).toBeLessThan(enemyBare.toEnemy[0]!.partner!.fight);
  });

  it("ruling R14: every lane victim is at 100% current health, whatever the attacker's own target says", () => {
    const inf = build(INFERNUS, { boons: 9, abilities: ABIL });
    const abrams = build(ABRAMS, { boons: 9, abilities: ABIL });
    const low = (b: BuildInputDraft): BuildInputDraft => ({ ...b, target: { ...targetOf(ds, b), currentHealthPct: 20 } });
    const full = laneTrade(ds, lane({ you: lh(inf), enemies: [lh(abrams)] }));
    const lowHp = laneTrade(ds, lane({ you: lh(low(inf)), enemies: [lh(low(abrams))] }));
    expect(lowHp).toEqual(full);
    // heroAsTarget is the target the trade uses
    expect(heroAsTarget(ds, inf)).toEqual(targetOf(ds, inf));
    const hand = fightDamage(ds, { ...inf, target: heroAsTarget(ds, abrams) }, 10).total;
    expect(full.toEnemy[0]!.you.fight).toBeCloseTo(hand, 9);
    expect(() => heroAsTarget(ds, build('hero_nobody', {}))).toThrow(RangeError);
  });

  it('rusted barrel cuts enemy weapon damage', () => {
    const d = withRustedFireRate(ds);
    // Abrams, not Haze: Haze's 10 s window holds two full magazines at either fire rate (M38's magazine timeline)
    const enemyIn = build(ABRAMS, { boons: 9, abilities: ABIL });
    const youIn = build(INFERNUS, { boons: 9, abilities: ABIL, items: [RUSTED] });
    const r = laneTrade(d, lane({ you: lh(youIn), enemies: [lh(enemyIn)] }));
    expect(debuffUptime(5, 16, 10)).toBe(0.5);
    expect(r.fromEnemy[0]!.fireRateCutPct).toBeCloseTo(32 * 0.5, 12);
    expect(r.fromEnemy[0]!.weaponCutPct).toBe(0);
    // the enemy's damage to you equals fightDamage with −16% fire rate
    const hand = fightDamage(d, { ...enemyIn, target: targetOf(d, youIn), extra: { spiritPower: 0, weaponDamagePct: 0, fireRatePct: -16 } }, 10).total;
    expect(r.fromEnemy[0]!.fight).toBeCloseTo(hand, 9);
    const uncut = fightDamage(d, { ...enemyIn, target: targetOf(d, youIn) }, 10).total;
    expect(r.fromEnemy[0]!.fight).toBeLessThan(uncut);
    // the window changes the uptime: T = 20 → casts at 0 and 16 cover 5 + 4 = 9 s
    const r20 = laneTrade(d, lane({ you: lh(youIn), enemies: [lh(enemyIn)], windowSeconds: 20 }));
    expect(r20.fromEnemy[0]!.fireRateCutPct).toBeCloseTo(32 * (9 / 20), 12);
  });

  it('item cooldown % shortens the debuff cooldown (M18)', () => {
    const d = withRustedFireRate(ds);
    const cdItem = d.items.find((i) => i.modifiers.some((m) => m.stat === 'item_cooldown_pct' && m.target === 'self' && m.condition === null && 'prop' in m.value))!;
    const cdMod = cdItem.modifiers.find((m) => m.stat === 'item_cooldown_pct')!;
    const pct = cdItem.props[(cdMod.value as { prop: string }).prop]!.value.base;
    const youIn = build(INFERNUS, { boons: 9, abilities: ABIL, items: [RUSTED, cdItem.key] });
    const r = laneTrade(d, lane({ you: lh(youIn), enemies: [lh(build(HAZE, { boons: 9, abilities: ABIL }))], windowSeconds: 30 }));
    const cd = 16 * (1 - pct / 100);
    expect(r.fromEnemy[0]!.fireRateCutPct).toBeCloseTo(32 * debuffUptime(5, cd, 30), 9);
  });

  it('R3: enemy-output debuffs cut both ways, so the mirror match stays even', () => {
    const d = withRustedFireRate(ds);
    const haze = lh(build(HAZE, { boons: 9, abilities: ABIL, items: [RUSTED] }));
    const r = laneTrade(d, lane({ you: haze, enemies: [haze] }));
    expect(r.fromEnemy[0]!.fireRateCutPct).toBeCloseTo(16, 12);
    expect(r.toEnemy[0]!.you.fight).toBeCloseTo(r.fromEnemy[0]!.fight, 9);
    expect(r.trade).toBe(1);
    // your damage into the enemy is cut by its Rusted Barrel: equal to fightDamage with −16% fire rate
    const hand = fightDamage(d, { ...haze.input, target: targetOf(d, haze.input), targetMods: [], extra: { spiritPower: 0, weaponDamagePct: 0, fireRatePct: -16 } }, 10).total;
    expect(r.toEnemy[0]!.you.fight).toBeCloseTo(hand, 9);
    // Haze's 10 s window is two full magazines at either fire rate, so check a window where the cut bites: T = 20, uptime 9/20
    const r20 = laneTrade(d, lane({ you: haze, enemies: [haze], windowSeconds: 20 }));
    const cut = 32 * (9 / 20);
    const tgt = targetOf(d, haze.input);
    const cut20 = fightDamage(d, { ...haze.input, target: tgt, extra: { spiritPower: 0, weaponDamagePct: 0, fireRatePct: -cut } }, 20).total;
    const full20 = fightDamage(d, { ...haze.input, target: tgt }, 20).total;
    expect(cut20).toBeLessThan(full20);
    expect(r20.toEnemy[0]!.you.fight).toBeCloseTo(cut20, 9);
    expect(r20.fromEnemy[0]!.fight).toBeCloseTo(cut20, 9);
    expect(r20.trade).toBe(1);
  });

  it('lane sizes', () => {
    const h = (k: string, items: string[] = []) => lh(build(k, { boons: 9, abilities: ABIL, items }), k === ABRAMS ? 3 : 1);
    const you = h(HAZE);
    const partner = h(INFERNUS);
    const e1 = h(ABRAMS);
    const e2 = h('hero_wraith');
    const cases: Array<[LaneHero | null, LaneTradeInput['enemies']]> = [
      [null, [e1]],
      [null, [e1, e2]],
      [partner, [e1]],
      [partner, [e1, e2]],
    ];
    for (const [p, enemies] of cases) {
      const r = laneTrade(ds, lane({ you, partner: p, enemies }));
      expect(r.toEnemy).toHaveLength(enemies.length);
      expect(r.fromEnemy).toHaveLength(enemies.length);
      const outs = r.toEnemy.map((t) => (t.you.fight + t.you.melee + (t.partner ? t.partner.fight + t.partner.melee : 0)) / t.maxHealth);
      expect(r.out).toBeCloseTo(outs.reduce((a, b) => a + b, 0) / outs.length, 12);
      const inc = r.fromEnemy.reduce((a, f) => a + f.fight + f.melee, 0);
      expect(r.in).toBeCloseTo(inc / r.yourMaxHealth, 12);
      expect(r.trade).toBeCloseTo(r.out / r.in, 12);
      for (const t of r.toEnemy) expect(t.partner === null).toBe(p === null);
      // each enemy's own max health
      enemies.forEach((e, i) => expect(r.toEnemy[i]!.maxHealth).toBe(computeBuild(ds, e.input).stats.maxHealth.value));
    }
    // a second enemy adds incoming damage, a partner adds outgoing damage
    const r11 = laneTrade(ds, lane({ you, enemies: [e1] }));
    const r12 = laneTrade(ds, lane({ you, enemies: [e1, e2] }));
    const r21 = laneTrade(ds, lane({ you, partner, enemies: [e1] }));
    expect(r12.in).toBeGreaterThan(r11.in);
    expect(r12.fromEnemy[0]!.fight).toBeCloseTo(r11.fromEnemy[0]!.fight, 9);
    expect(r21.out).toBeGreaterThan(r11.out);
    expect(r21.in).toBe(r11.in);
  });

  it('enemies cross their debuffs between them', () => {
    const you = lh(build(HAZE, { boons: 9, abilities: ABIL }));
    const e1 = lh(build(INFERNUS, { boons: 9, abilities: ABIL }));
    const e2 = (items: string[]) => lh(build(ABRAMS, { boons: 9, abilities: ABIL, items }));
    const a = laneTrade(noInvest, lane({ you, enemies: [e1, e2([MYSTIC_VULN])] }));
    const b = laneTrade(noInvest, lane({ you, enemies: [e1, e2([])] }));
    expect(a.fromEnemy[0]!.fight).toBeGreaterThan(b.fromEnemy[0]!.fight * 1.01);
  });

  it('no incoming damage gives trade = Infinity', () => {
    const d = JSON.parse(JSON.stringify(ds)) as Dataset;
    const dud = d.heroes.find((h) => h.key === ABRAMS)!;
    dud.weapon.bulletDamage = 0;
    dud.perBoon.bulletDamage = 0;
    dud.base.heavyMelee = 0;
    dud.base.lightMelee = 0;
    dud.perBoon.heavyMelee = 0;
    dud.perBoon.lightMelee = 0;
    const r = laneTrade(d, lane({ you: lh(build(HAZE, { boons: 9, abilities: ABIL })), enemies: [lh(build(ABRAMS, { boons: 9, abilities: LOCKED }), 3)] }));
    expect(r.fromEnemy[0]).toMatchObject({ fight: 0, melee: 0 });
    expect(r.in).toBe(0);
    expect(r.out).toBeGreaterThan(0);
    expect(r.trade).toBe(Infinity);
  });

  it('rejects a window outside 3..30 s', () => {
    const haze = lh(build(HAZE));
    expect(() => laneTrade(ds, lane({ you: haze, enemies: [haze], windowSeconds: 2 }))).toThrow(RangeError);
    expect(() => laneTrade(ds, lane({ you: haze, enemies: [haze], windowSeconds: Number.NaN }))).toThrow(RangeError);
  });
});
