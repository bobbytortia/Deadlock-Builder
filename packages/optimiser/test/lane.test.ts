import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { walkStages, walkToSouls } from '@dbm/builds';
import { computeBuild, fightDamage, heroAsTarget, laneTrade, laneTrader, targetDebuffs } from '@dbm/engine';
import type { CommunityBuild, Dataset, LaneHero, LaneTradeInput, LaneTradeResult } from '@dbm/schema';
import { buildProblem } from '../src/problem.ts';
import { MELEE_HEAVY, NO_CROSS, heavyMeleePer10s, laneLoadout, recommendLane, whyLine } from '../src/lane/index.ts';
import type { LaneRequest, LaneResult } from '../src/lane/index.ts';
import { SETTINGS, loadDataset } from './helpers.ts';

const ds: Dataset = loadDataset();
const snapshot = JSON.parse(readFileSync(new URL('../../../data/builds.json', import.meta.url), 'utf8')) as { builds: CommunityBuild[] };

const INFERNUS = 'hero_inferno';
const HAZE = 'hero_haze';
const ABRAMS = 'hero_atlas';
const LASH = 'hero_lash';
const REBUTTAL = 'upgrade_melee_rebuttal';
const BULLET_LIFESTEAL = ds.items.find((i) => i.name === 'Bullet Lifesteal')!.key;

/** The most-played snapshot build of a hero (the main thread's choice in the app). */
function mostPlayed(heroKey: string): CommunityBuild | null {
  const id = ds.heroes.find((h) => h.key === heroKey)!.id;
  let best: CommunityBuild | null = null;
  for (const b of snapshot.builds) if (b.heroId === id && (best === null || (b.stats?.matches ?? 0) > (best.stats?.matches ?? 0))) best = b;
  return best;
}

function laneReq(o: Partial<LaneRequest> = {}): LaneRequest {
  const partnerKey = o.partnerKey === undefined ? HAZE : o.partnerKey;
  const enemyKeys = o.enemyKeys ?? [ABRAMS, LASH];
  const builds: Record<string, CommunityBuild | null> = {};
  for (const k of [partnerKey, ...enemyKeys]) if (k !== null) builds[k] = mostPlayed(k);
  return { heroKey: INFERNUS, partnerKey, enemyKeys, souls: 3000, windowSeconds: 10, settings: SETTINGS, builds, ...o };
}

const ok = (r: ReturnType<typeof recommendLane>): LaneResult => {
  if (r.status !== 'ok') throw new Error(`infeasible: ${r.reason}`);
  return r;
};

const itemOf = (key: string) => ds.items.find((i) => i.key === key)!;

describe('walkToSouls', () => {
  it('at 3,000 equals the Lane stage of walkStages', () => {
    const b = mostPlayed(ABRAMS)!;
    expect(walkToSouls(ds, b, 3000)).toEqual(walkStages(ds, b).stages[0]);
  });
});

describe('melee-heavy list', () => {
  it('is the approved four, each with a reason', () => {
    expect(Object.keys(MELEE_HEAVY).sort()).toEqual(['hero_atlas', 'hero_nano', 'hero_punkgoat', 'hero_yamato']);
    for (const [k, why] of Object.entries(MELEE_HEAVY)) {
      expect(ds.heroes.some((h) => h.key === k)).toBe(true);
      expect(why.length).toBeGreaterThan(0);
    }
    expect(heavyMeleePer10s(ABRAMS)).toBe(3);
    expect(heavyMeleePer10s(HAZE)).toBe(1);
  });
});

describe('recommendLane: Infernus + Haze vs Abrams + Lash at 3,000', () => {
  let r: LaneResult;
  beforeAll(() => {
    r = ok(recommendLane(ds, laneReq()));
  });

  it('legality: the suggested buy fits souls and slots, no item with its component, no duplicates', () => {
    const items = r.suggested.items;
    expect(new Set(items).size).toBe(items.length);
    expect(items.length).toBeLessThanOrEqual(9);
    expect(items.reduce((a, k) => a + itemOf(k).cost, 0)).toBeLessThanOrEqual(3000);
    const problem = buildProblem(ds, { heroKey: INFERNUS, souls: 3000, measure: { kind: 'fight', windowSeconds: 10 }, minGreen: 0, locks: [], excludes: [], settings: SETTINGS, skipRelevance: true });
    if ('status' in problem) throw new Error(problem.reason);
    for (const k of items) for (const c of problem.byKey[k]!.componentsDeep) expect(items).not.toContain(c);
    expect(problem.tierSets).toContainEqual(r.suggested.abilities);
  });

  it('the suggested buy is no worse than the best single ranked item', () => {
    const bestSingle = Math.max(...r.ranked.map((x) => x.valuePct));
    const suggestedPct = (r.suggested.verdict.trade / r.base.trade - 1) * 100;
    expect(suggestedPct).toBeGreaterThanOrEqual(bestSingle - 1e-9);
  });

  it('ranked: sorted by value, then cost, then key; every value finite', () => {
    for (let i = 1; i < r.ranked.length; i++) {
      const a = r.ranked[i - 1]!;
      const b = r.ranked[i]!;
      const order = b.valuePct - a.valuePct || itemOf(a.key).cost - itemOf(b.key).cost || (a.key < b.key ? -1 : 1);
      expect(order).toBeLessThan(0);
    }
    for (const x of r.ranked) {
      expect(Number.isFinite(x.valuePct)).toBe(true);
      expect(x.why.length).toBeGreaterThan(0);
    }
  });

  it('rebuttal vs abrams: Rebuttal defends, and Abrams counted melee-heavy raises its value', () => {
    const reb = r.ranked.find((x) => x.key === REBUTTAL)!;
    expect(reb.defencePct).toBeGreaterThan(0);
    expect(r.meleeHeavy).toContain(ABRAMS);
    const { [ABRAMS]: _gone, ...withoutAbrams } = MELEE_HEAVY;
    const r2 = ok(recommendLane(ds, laneReq(), { meleeHeavy: withoutAbrams }));
    const reb2 = r2.ranked.find((x) => x.key === REBUTTAL)!;
    expect(reb.valuePct).toBeGreaterThan(reb2.valuePct);
    expect(r2.meleeHeavy).not.toContain(ABRAMS);
  });

  it("R13: Bullet Lifesteal's why line leads with its own health, its largest own effect", () => {
    expect(r.ranked.find((x) => x.key === BULLET_LIFESTEAL)!.why).toMatch(/^\+\d+ health: survive/);
  });

  it("Battle Vest's why line names its resists, not the melee side effect", () => {
    expect(r.ranked.find((x) => x.key === 'upgrade_regenerating_bullet_shield')!.why).toMatch(/^cuts .*weapon and ability damage to you by/);
  });

  it("R8/R13: Rebuttal's why line mentions its melee cut on Abrams (first or as the 'also' part)", () => {
    const why = r.ranked.find((x) => x.key === REBUTTAL)!.why;
    expect(why).toMatch(/Abrams/);
    expect(why).toMatch(/melee/);
  });

  it('deterministic: two runs are deep-equal', () => {
    expect(ok(recommendLane(ds, laneReq()))).toEqual(r);
  });
});

describe('recommendLane: edge cases', () => {
  it('no build: a hero with builds[key] = null gets boons only and a valid loadout', () => {
    const r = ok(recommendLane(ds, laneReq({ builds: { [HAZE]: null, [ABRAMS]: mostPlayed(ABRAMS), [LASH]: mostPlayed(LASH) } })));
    const haze = r.loadouts.find((l) => l.heroKey === HAZE)!;
    expect(haze.source).toEqual({ kind: 'none' });
    expect(haze.input.items).toEqual([]);
    expect(computeBuild(ds, haze.input).warnings).toEqual([]);
    const direct = laneLoadout(ds, HAZE, null, 3000);
    // the trade adds My build's distance and headshot rate (spec lane-mode §5.1)
    expect({ ...direct, input: { ...direct.input, combat: SETTINGS.combat } }).toEqual(haze);
    expect(direct.input.abilities.some((a) => a !== 'locked')).toBe(true);
  });

  it('nothing helps: at 800 souls with every candidate excluded, the suggested buy is empty', () => {
    const r = ok(recommendLane(ds, laneReq({ souls: 800 }), { excludeCandidates: true }));
    expect(r.suggested.items).toEqual([]);
    expect(r.ranked).toEqual([]);
    expect(r.suggested.verdict).toEqual(r.base);
  });

  it('R9: when cheap greedy picks block the best single item, the best single item is kept', () => {
    // at 1,600 souls Extra Health has the best gain per soul, then a weak 800 item fills the budget; no single swap can fit
    // Battle Vest (1,600) beside an 800 item, yet Battle Vest alone trades better
    const only = ['upgrade_health', 'upgrade_extra_charge', 'upgrade_regenerating_bullet_shield'];
    const q = laneReq({ souls: 1600 });
    const greedy = ok(recommendLane(ds, q, { onlyCandidates: only, skipBestSingleGuard: true }));
    expect([...greedy.suggested.items].sort()).toEqual(['upgrade_extra_charge', 'upgrade_health']);
    const r = ok(recommendLane(ds, q, { onlyCandidates: only }));
    expect(r.suggested.items).toEqual(['upgrade_regenerating_bullet_shield']);
    expect(r.suggested.verdict.trade).toBeGreaterThan(greedy.suggested.verdict.trade);
    expect(r.ranked[0]!.key).toBe('upgrade_regenerating_bullet_shield');
  });

  it('1v1 with no partner works, and youVsEnemy1 gives the fight damage the trade used for you into enemy 1', () => {
    const r = ok(recommendLane(ds, laneReq({ partnerKey: null, enemyKeys: [HAZE] })));
    expect(r.loadouts.map((l) => l.heroKey)).toEqual([HAZE]);
    expect(Number.isFinite(r.base.trade)).toBe(true);
    // with no partner nothing crosses to you; precondition: no enemy-output debuff of enemy 1 cuts your damage either
    const enemy1 = r.loadouts[0]!;
    expect(targetDebuffs(ds, enemy1.input).some((m) => m.stat === 'enemy_weapon_damage_pct' || m.stat === 'enemy_fire_rate_pct')).toBe(false);
    const trade = laneTrade(ds, {
      you: { input: { heroKey: INFERNUS, boons: r.youVsEnemy1.boons, abilities: r.suggested.abilities, items: r.suggested.items, conditions: SETTINGS.conditions, combat: SETTINGS.combat, target: SETTINGS.target }, heavyMeleePer10s: 1 },
      partner: null,
      enemies: [{ input: enemy1.input, heavyMeleePer10s: heavyMeleePer10s(HAZE) }],
      windowSeconds: 10,
      noCross: NO_CROSS,
    });
    expect(trade.trade).toBeCloseTo(r.suggested.verdict.trade, 12);
    expect(r.youVsEnemy1.targetMods ?? []).toEqual([]);
    expect(r.youVsEnemy1.items).toEqual(r.suggested.items);
    expect(r.youVsEnemy1.target?.maxHealth).toBe(trade.toEnemy[0]!.maxHealth);
    expect(fightDamage(ds, r.youVsEnemy1, 10).total).toBe(trade.toEnemy[0]!.you.fight);
  });

  it("ruling R14: My build's target current health does not reach the lane; youVsEnemy1's target is enemy 1 at 100%", () => {
    const q = laneReq({ partnerKey: null, enemyKeys: [HAZE] });
    const full = ok(recommendLane(ds, q));
    const low = ok(recommendLane(ds, { ...q, settings: { ...SETTINGS, target: { ...SETTINGS.target, currentHealthPct: 30 } } }));
    expect(low).toEqual(full);
    expect(full.youVsEnemy1.target).toEqual(heroAsTarget(ds, full.loadouts[0]!.input));
    expect(full.youVsEnemy1.target?.currentHealthPct).toBe(100);
  });

  it('an unknown hero is infeasible', () => {
    expect(recommendLane(ds, laneReq({ heroKey: 'hero_nobody' })).status).toBe('infeasible');
  });
});

describe("A133: the non-dominated tier sets give the exhaustive search's answer", () => {
  const lanes: Array<[string, Partial<LaneRequest>]> = [
    ['Infernus + Haze vs Abrams + Lash at 3,000', {}],
    ['Haze vs Yamato at 6,000 (1v1)', { heroKey: HAZE, partnerKey: null, enemyKeys: ['hero_yamato'], souls: 6000 }],
    ['Lady Geist + Warden vs Viscous + Dynamo at 3,000', { heroKey: 'hero_ghost', partnerKey: 'hero_warden', enemyKeys: ['hero_viscous', 'hero_dynamo'] }],
  ];
  for (const [name, o] of lanes) {
    it(name, { timeout: 180_000 }, () => {
      const q = laneReq(o);
      const pruned = ok(recommendLane(ds, q));
      const full = ok(recommendLane(ds, q, { exhaustiveTiers: true }));
      expect(pruned.base).toEqual(full.base);
      expect(pruned.ranked).toEqual(full.ranked);
      expect(pruned.suggested).toEqual(full.suggested);
    });
  }
});

describe('laneTrader (the cached path) equals laneTrade', () => {
  // final review I2: the second lane's partner owns Juggernaut (noCross), which must cut nothing in either path
  it.each([['partner as in the snapshot', []], ['partner with Juggernaut', ['upgrade_juggernaut']]] as const)('on 20 random builds of you (%s)', (_name, extra) => {
    const lh = (heroKey: string): LaneHero => ({ input: { ...laneLoadout(ds, heroKey, mostPlayed(heroKey), 3000).input }, heavyMeleePer10s: heavyMeleePer10s(heroKey) });
    const partner = lh(HAZE);
    partner.input = { ...partner.input, items: [...(partner.input.items ?? []), ...extra] };
    const lane: Omit<LaneTradeInput, 'you'> = { partner, enemies: [lh(ABRAMS), lh(LASH)], windowSeconds: 10, noCross: NO_CROSS };
    const trader = laneTrader(ds, lane);
    const problem = buildProblem(ds, { heroKey: INFERNUS, souls: 9000, measure: { kind: 'fight', windowSeconds: 10 }, minGreen: 0, locks: [], excludes: [], settings: SETTINGS, skipRelevance: true });
    if ('status' in problem) throw new Error(problem.reason);
    // deterministic PRNG (mulberry32): the test never changes between runs
    let seed = 12345;
    const rand = (): number => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const cands = problem.candidates;
    for (let n = 0; n < 20; n++) {
      const items: string[] = [];
      const size = Math.floor(rand() * 7);
      while (items.length < size) {
        const c = cands[Math.floor(rand() * cands.length)]!;
        if (!items.includes(c.key) && !items.some((k) => problem.byKey[k]!.componentsDeep.includes(c.key) || c.componentsDeep.includes(k))) items.push(c.key);
      }
      const abilities = problem.tierSets[Math.floor(rand() * problem.tierSets.length)]!;
      const you: LaneHero = { input: { heroKey: INFERNUS, boons: problem.boons, abilities, items, conditions: {} }, heavyMeleePer10s: 1 };
      expect(trader(you)).toEqual(laneTrade(ds, { ...lane, you }));
    }
  });
});

describe('whyLine', () => {
  const side = (fight: number, melee: number) => ({ fight, melee });
  const trade = (o: { you?: number; partner?: number; e1Fight?: number; e1Melee?: number; cut?: number; health?: number }): LaneTradeResult => {
    const toEnemy = [{ you: side(o.you ?? 500, 0), partner: side(o.partner ?? 500, 0), maxHealth: 1000 }];
    const fromEnemy = [{ ...side(o.e1Fight ?? 400, o.e1Melee ?? 100), weaponCutPct: 0, fireRateCutPct: o.cut ?? 0 }];
    const yourMaxHealth = o.health ?? 1000;
    const out = (toEnemy[0]!.you.fight + toEnemy[0]!.partner.fight) / 1000;
    const inn = (fromEnemy[0]!.fight + fromEnemy[0]!.melee) / yourMaxHealth;
    return { trade: out / inn, out, in: inn, yourMaxHealth, toEnemy, fromEnemy };
  };
  const line = (w: LaneTradeResult, wo = trade({})) =>
    whyLine(ds, 'x', { without: wo, with: w, windowSeconds: 10, enemyKeys: [ABRAMS], valuePct: (w.trade / wo.trade - 1) * 100 });

  it('an item that changes nothing says so', () => {
    expect(line(trade({}))).toBe('no effect in this trade');
  });
  it('a melee cut names the enemy and the cut the trade counted', () => {
    expect(line(trade({ e1Melee: 78 }))).toBe("cuts Abrams's melee damage to you by 22%");
  });
  it('an enemy-output cut that moved the damage says how much; one that moved nothing claims nothing', () => {
    expect(line(trade({ cut: 32, e1Fight: 310 }))).toBe("cuts Abrams's damage to you by 18%");
    expect(line(trade({ cut: 32 }))).toBe('no effect in this trade');
  });
  it('damage through the partner says so; health says how much longer you survive', () => {
    expect(line(trade({ partner: 640 }))).toBe("+14% damage into Abrams (mostly your partner's: your debuffs apply to their damage too)");
    expect(line(trade({ health: 1180 }))).toBe('+180 health: survive 3.6 s longer');
  });
});
