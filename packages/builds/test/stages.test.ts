import { describe, expect, it } from 'vitest';
import type { CommunityBuild, Dataset } from '@dbm/schema';
import snapshot from '../../../testdata/dataset-2026-11-26.json';
import build256053 from '../../../testdata/community/build-256053.json';
import infernusAbilityIds from '../../../testdata/community/ability-ids.json';
import { levelAtSouls, normaliseBuild, STAGES, walkStages } from '../src/index.ts';

// ---------------------------------------------------------------- synthetic dataset
type SynthItem = { key: string; id: number; cost: number; tier: number; components?: string[] };
const AB_KEYS = ['ab1', 'ab2', 'ab3', 'ab4'];
const AB_IDS = [11, 22, 33, 44];

function synth(items: SynthItem[], abilityIds: Array<number | null> = AB_IDS): Dataset {
  const upgrades = [1, 2, 5].map((cost, i) => ({ tier: i + 1, cost }));
  return {
    heroes: [{ id: 1, key: 'hero_x', abilityKeys: AB_KEYS }],
    abilities: AB_KEYS.map((key, i) => ({ key, id: abilityIds[i], upgrades })),
    items: items.map((i) => ({ components: [], ...i })),
    levels: [
      { level: 0, souls: 0, boons: 0, abilityUnlocks: 1, abilityPoints: 0 },
      { level: 1, souls: 500, boons: 1, abilityUnlocks: 1, abilityPoints: 1 },
      { level: 2, souls: 5000, boons: 2, abilityUnlocks: 3, abilityPoints: 3 },
      { level: 3, souls: 40000, boons: 3, abilityUnlocks: 4, abilityPoints: 32 },
    ],
  } as unknown as Dataset;
}

function mkBuild(
  categories: Array<{ name: string; ids: number[]; optional?: boolean }>,
  abilityOrder: CommunityBuild['abilityOrder'] = [],
): CommunityBuild {
  return {
    id: 1, version: 1, heroId: 1, name: 't', description: null, language: 0,
    updatedAt: '2026-01-01T00:00:00.000Z', favorites: 0, stats: null,
    categories: categories.map((c) => ({
      name: c.name,
      optional: c.optional ?? false,
      items: c.ids.map((itemId) => ({ itemId, imbueAbilityId: null, annotation: null })),
    })),
    abilityOrder,
  };
}

const stage = (r: ReturnType<typeof walkStages>, id: string) => r.stages.find((s) => s.id === id)!;

describe('levelAtSouls', () => {
  it('matches the spec table', () => {
    const levels = (snapshot as unknown as Dataset).levels;
    expect(STAGES.map((s) => s.souls)).toEqual([3000, 9000, 18000, 32000, 48600]);
    expect(STAGES.map((s) => levelAtSouls(levels, s.souls).boons)).toEqual([6, 14, 23, 29, 35]);
  });
});

describe('walkStages: items', () => {
  it('buys in order until the budget runs out, without skipping ahead', () => {
    const ds = synth([
      { key: 'A', id: 1, cost: 1000, tier: 1 },
      { key: 'B', id: 2, cost: 2500, tier: 2 },
      { key: 'C', id: 3, cost: 300, tier: 1 },
    ]);
    const r = walkStages(ds, mkBuild([{ name: 'Core', ids: [1, 2, 3] }]));
    const lane = stage(r, 'lane');
    expect(lane.items).toEqual(['A']); // B: 1000+2500 > 3000 -> stop; C (300) would fit but is not skipped to
    expect(lane.spent).toBe(1000);
    expect(stage(r, 'early').items).toEqual(['A', 'B', 'C']);
  });

  it('upgrade replaces its component in place', () => {
    const ds = synth([
      { key: 'A', id: 1, cost: 500, tier: 1 },
      { key: 'B', id: 2, cost: 800, tier: 1 },
      { key: 'D', id: 4, cost: 1250, tier: 2, components: ['A'] },
    ]);
    const lane = stage(walkStages(ds, mkBuild([{ name: 'Core', ids: [1, 2, 4] }])), 'lane');
    expect(lane.items).toEqual(['D', 'B']);
    expect(lane.spent).toBe(500 + 800 + 750); // 1250 + 800
  });

  it('skips an already-owned item and a component of an owned item', () => {
    const ds = synth([
      { key: 'A', id: 1, cost: 500, tier: 1 },
      { key: 'D', id: 4, cost: 1250, tier: 2, components: ['A'] },
    ]);
    const lane = stage(walkStages(ds, mkBuild([{ name: 'Core', ids: [1, 4, 1, 4, 1] }])), 'lane');
    expect(lane.items).toEqual(['D']);
    expect(lane.spent).toBe(1250);
  });

  function twelve(tiers: number[], costs: number[]): SynthItem[] {
    return [
      ...tiers.map((tier, i) => ({ key: `i${i + 1}`, id: i + 1, cost: costs[i]!, tier })),
      { key: 'X', id: 99, cost: 3200, tier: 3 },
    ];
  }

  it('sells the lowest tier when full (slot 4 replaced, floor(cost/2) refunded)', () => {
    const tiers = [2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 2, 2];
    const costs = [800, 800, 800, 801, 800, 800, 800, 800, 800, 800, 800, 800];
    const ds = synth(twelve(tiers, costs));
    const full = stage(walkStages(ds, mkBuild([{ name: 'Core', ids: [...Array(12).keys()].map((i) => i + 1).concat(99) }])), 'full');
    expect(full.items).toHaveLength(12);
    expect(full.items[3]).toBe('X');
    expect(full.items.filter((k) => k === 'i4')).toHaveLength(0);
    // 11*800 + 801 = 9601, then X 3200 - floor(801/2)=400 -> 12401
    expect(full.spent).toBe(9601 + 3200 - 400);
  });

  it('upgrading two owned components consumes both; on a tier tie the earliest bought is sold', () => {
    const ds = synth([
      ...Array.from({ length: 12 }, (_, i) => ({ key: `i${i + 1}`, id: i + 1, cost: 800, tier: 1 })),
      { key: 'U', id: 99, cost: 1600, tier: 2, components: ['i1', 'i2'] },
    ]);
    // i1 and i2 both owned: U is an upgrade of two owned items, so nothing is sold
    const ids = [...Array(12).keys()].map((i) => i + 1);
    const a = stage(walkStages(ds, mkBuild([{ name: 'c', ids: [...ids, 99] }])), 'full');
    expect(a.items).toContain('U');
    expect(a.items).toHaveLength(11);
    // plain tie among twelve tier-1 items
    const ds2 = synth([
      ...Array.from({ length: 12 }, (_, i) => ({ key: `i${i + 1}`, id: i + 1, cost: 800, tier: 1 })),
      { key: 'Y', id: 98, cost: 1600, tier: 2 },
    ]);
    const b = stage(walkStages(ds2, mkBuild([{ name: 'c', ids: [...ids, 98] }])), 'full');
    expect(b.items[0]).toBe('Y'); // earliest bought of the tier-1 tie
  });

  it('component chains are transitive: owning E skips A; buying E consumes owned A', () => {
    const ds = synth([
      { key: 'A', id: 1, cost: 500, tier: 1 },
      { key: 'D', id: 4, cost: 1000, tier: 2, components: ['A'] },
      { key: 'E', id: 5, cost: 2000, tier: 3, components: ['D'] },
    ]);
    // E first, then A is a grandchild component of an owned item: skipped
    const skip = stage(walkStages(ds, mkBuild([{ name: 'c', ids: [5, 1] }])), 'lane');
    expect(skip.items).toEqual(['E']);
    expect(skip.spent).toBe(2000);
    // A owned, then E: consumes A, discount cost(A)
    const up = stage(walkStages(ds, mkBuild([{ name: 'c', ids: [1, 5] }])), 'lane');
    expect(up.items).toEqual(['E']);
    expect(up.spent).toBe(500 + (2000 - 500));
  });

  it('affordability ignores the sell refund (refund never funds its own purchase)', () => {
    // 12 x 1000 spent, full. X costs 20001: 12000 + 20001 = 32001 > 32000 (late), although a 500 refund would allow it.
    const ds2 = synth([
      ...Array.from({ length: 12 }, (_, i) => ({ key: `i${i + 1}`, id: i + 1, cost: 1000, tier: 1 })),
      { key: 'X', id: 99, cost: 20001, tier: 2 },
    ]);
    const ids = [...Array(12).keys()].map((i) => i + 1);
    const late = stage(walkStages(ds2, mkBuild([{ name: 'c', ids: [...ids, 99] }])), 'late');
    expect(late.items).not.toContain('X');
    expect(late.spent).toBe(12000);
  });

  it('unknown item ids are skipped and listed once', () => {
    const ds = synth([
      { key: 'A', id: 1, cost: 500, tier: 1 },
      { key: 'B', id: 2, cost: 800, tier: 1 },
    ]);
    const r = walkStages(ds, mkBuild([{ name: 'Core', ids: [1, 999, 2, 999] }]));
    const lane = stage(r, 'lane');
    expect(lane.items).toEqual(['A', 'B']);
    expect(lane.unknownItemIds).toEqual([999]);
  });

  it('all-optional build gives empty stages', () => {
    const ds = synth([{ key: 'A', id: 1, cost: 500, tier: 1 }]);
    const r = walkStages(ds, mkBuild([{ name: 'Good Gun Options', ids: [1], optional: true }]));
    expect(r.stages).toHaveLength(5);
    for (const s of r.stages) expect(s.items).toEqual([]);
    expect(r.skippedCategories).toEqual(['Good Gun Options']);
  });

  it('includeCategories turns an optional category on', () => {
    const ds = synth([
      { key: 'A', id: 1, cost: 500, tier: 1 },
      { key: 'B', id: 2, cost: 800, tier: 1 },
    ]);
    const b = mkBuild([
      { name: 'Core', ids: [1] },
      { name: 'Situational', ids: [2], optional: true },
    ]);
    expect(stage(walkStages(ds, b), 'lane').items).toEqual(['A']);
    const on = walkStages(ds, b, { includeCategories: new Set(['Situational']) });
    expect(stage(on, 'lane').items).toEqual(['A', 'B']);
    expect(on.skippedCategories).toEqual([]);
  });
});

describe('walkStages: abilities', () => {
  const ds = synth([]);
  it('follows unlock and upgrade within the level budgets', () => {
    // Lane level row: 1 unlock, 1 point
    const order: CommunityBuild['abilityOrder'] = [
      { abilityId: 11, kind: 'unlock' },
      { abilityId: 11, kind: 'upgrade' },
      { abilityId: 22, kind: 'unlock' },
    ];
    const lane = stage(walkStages(ds, mkBuild([], order)), 'lane');
    expect(lane.abilityOrderUnavailable).toBe(false);
    expect(lane.abilities).toEqual([1, 'locked', 'locked', 'locked']);
    expect(lane.boons).toBe(1);
  });

  it('falls back to unlock-by-slot when ids are unknown', () => {
    const order: CommunityBuild['abilityOrder'] = [
      { abilityId: 12345, kind: 'unlock' },
      { abilityId: 11, kind: 'upgrade' },
    ];
    const r = walkStages(ds, mkBuild([], order));
    expect(stage(r, 'lane').abilityOrderUnavailable).toBe(true);
    expect(stage(r, 'lane').abilities).toEqual([0, 'locked', 'locked', 'locked']);
    expect(stage(r, 'early').abilities).toEqual([0, 0, 0, 'locked']); // 3 unlocks, no upgrades
    expect(stage(r, 'full').abilities).toEqual([0, 0, 0, 0]);
  });

  it('falls back when Ability.id is null', () => {
    const nullDs = synth([], [null, null, null, null]);
    const r = walkStages(nullDs, mkBuild([], [{ abilityId: 11, kind: 'unlock' }]));
    expect(stage(r, 'lane').abilityOrderUnavailable).toBe(true);
    expect(stage(r, 'lane').abilities).toEqual([0, 'locked', 'locked', 'locked']);
  });
});

// ---------------------------------------------------------------- real build
/*
 * Build 256053 (Infernus) against testdata/dataset-2026-11-26.json. Hand derivation.
 *
 * Categories walked, in order (optional ones skipped: "Early Options", "Good Gun Options", "Good Green Options",
 * "Good Spirit Options"): 1. Early, 2. CORE, Armors, End Game : Attack / Defense / Good Greens.
 * Item sequence (price = cost, or cost - owned component cost):
 *   1 rapid_rounds 800 | 2 soaring_spirit 1600 (component improved_spirit not owned) | 3 blitz_bullets 1600-800=800
 *   (replaces rapid_rounds in slot 1) | 4 healbane 1600 | 5 titan_round 1600 (clip_size not owned) |
 *   6 health_stealing_magic 1600 | 7 arcane_extension 1600 | 8 magic_vulnerability 1600 | 9 toxic_bullets 3200 |
 *   10 reduce_debuff_duration 3200 | 11 imbued_duration_extender 3200-1600=1600 (replaces arcane_extension) |
 *   12 tech_defense_shredders 1600 | 13 escalating_exposure 6400-1600=4800 (replaces magic_vulnerability) |
 *   14 ricochet 6400 | 15 tech_overflow 6400-1600=4800 (replaces health_stealing_magic) |
 *   16 boundless_spirit 6400-1600=4800 (replaces soaring_spirit) | 17 inhibitor 6400 | 18 spellslinger_headshots
 *   3200-1600=1600 (tech_defense_shredders owned)
 * Running spent after each: 800, 2400, 3200, 4800, 6400, 8000, 9600, 11200, 14400, 17600, 19200, 20800, 25600,
 *   32000, 36800, 41600, 48000, (49600).
 *
 * Stage   souls  level row (boons/unlocks/points)  items bought (last spent)             stopped at, why
 * Lane    3000   6 / 3 / 4      1,2          (2400)   #3 blitz_bullets: 2400+800 = 3200 > 3000
 * Early   9000   14 / 4 / 11    1-6          (8000)   #7 arcane_extension: 8000+1600 = 9600 > 9000
 * Mid     18000  23 / 4 / 20    1-10         (17600)  #11 imbued_duration_extender: 17600+1600 = 19200 > 18000
 * Late    32000  29 / 4 / 26    1-14         (32000)  #15 tech_overflow: 32000+4800 = 36800 > 32000
 * Full    48600  35 / 4 / 32    1-17         (48000)  #18 spellslinger_headshots: 48000+1600 = 49600 > 48600
 * (never 12 slots full before the end, so no selling: Full holds exactly 12 items after the upgrades.)
 *
 * Ability order (28 steps). Slots: N = incendiary_projectile (1), F = flame_dash (2), A = afterburn (3),
 * B = fire_bomb (4). Upgrade point cost of the next tier is 1, 2, 5. Steps:
 *  1 U A | 2 up A | 3 U F | 4 U N | 5 U B | 6 up F | 7 up A | 8 up A | 9 up N | 10 up F | 11 up N | 12 up N |
 *  13 up F | 14 up B | 15 up B | 16 up B | 17..28 repeats: U A, up A, up A, U F, up F, up F, U N, up N, up N,
 *  U B, up B, up B (every repeated unlock is skipped as already unlocked; repeated upgrades only act if the
 *  ability is below tier 3).
 *
 * Lane (3 unlocks, 4 points): 1 A=0; 2 A=1 (p1); 3 F=0; 4 N=0 (3/3 unlocks); 5 U B skipped (no unlock budget);
 *   6 F=1 (p2); 7 A=2 (p4); 8 up A costs 5: skip; 9 up N costs 1: 5>4 skip; 10-13 skip (cost>left);
 *   14-16 B locked skip; 17-28 all skipped (points exhausted or unlock). -> [N0, F1, A2, B locked]
 * Early (4 unlocks, 11 points): 1-4 as above, 5 B=0; 6 F=1 (p2); 7 A=2 (p4); 8 A=3 (p9); 9 N=1 (p10);
 *   10 up F cost 2: 12>11 skip; 11 up N cost 2 skip; 12 skip; 13 skip; 14 B=1 (p11); 15,16 skip; 17-28 skip
 *   (A capped, unlocks repeated, remaining upgrades cost >= 2 with 0 points left). -> [N1, F1, A3, B1]
 * Mid (4, 20): through step 9 as Early (p10); 10 F=2 (p12); 11 N=2 (p14); 12 N=3 (p19); 13 up F cost 5: 24>20
 *   skip; 14 B=1 (p20); 15,16 skip; 17-28 skip (0 points, or capped). -> [N3, F2, A3, B1]
 * Late (4, 26): through step 12 p19; 13 F=3 (p24); 14 B=1 (p25); 15 up B cost 2: 27>26 skip; 16 skip;
 *   17-28 skip (repeated up B costs 2: 27>26). -> [N3, F3, A3, B1]
 * Full (4, 32): steps 1-16 apply: p = 8 per ability for N, F, A + 8 for B = 32; repeats skipped (all capped).
 *   -> [3, 3, 3, 3]
 */
describe('real build 256053 (snapshot dataset)', () => {
  const ds: Dataset = (() => {
    const copy = JSON.parse(JSON.stringify(snapshot)) as { abilities: Array<{ key: string; id: number | null }> };
    const ids = infernusAbilityIds as Record<string, number>;
    for (const a of copy.abilities) if (a.key in ids) a.id = ids[a.key]!;
    return copy as unknown as Dataset;
  })();
  const build = normaliseBuild((build256053 as unknown[])[0], null)!;
  const r = walkStages(ds, build);

  it('skips the four optional categories and lists them', () => {
    expect(r.skippedCategories).toEqual(['Early Options', 'Good Gun Options', 'Good Green Options', 'Good Spirit Options']);
    for (const s of r.stages) {
      expect(s.unknownItemIds).toEqual([]);
      expect(s.abilityOrderUnavailable).toBe(false);
    }
  });

  it('lane', () => {
    const s = stage(r, 'lane');
    expect([s.boons, s.spent]).toEqual([6, 2400]);
    expect(s.items).toEqual(['upgrade_rapid_rounds', 'upgrade_soaring_spirit']);
    expect(s.abilities).toEqual([0, 1, 2, 'locked']);
  });
  it('early', () => {
    const s = stage(r, 'early');
    expect([s.boons, s.spent]).toEqual([14, 8000]);
    expect(s.items).toEqual([
      'upgrade_blitz_bullets', 'upgrade_soaring_spirit', 'upgrade_healbane', 'upgrade_titan_round',
      'upgrade_health_stealing_magic',
    ]);
    expect(s.abilities).toEqual([1, 1, 3, 1]);
  });
  it('mid', () => {
    const s = stage(r, 'mid');
    expect([s.boons, s.spent]).toEqual([23, 17600]);
    expect(s.items).toEqual([
      'upgrade_blitz_bullets', 'upgrade_soaring_spirit', 'upgrade_healbane', 'upgrade_titan_round',
      'upgrade_health_stealing_magic', 'upgrade_arcane_extension', 'upgrade_magic_vulnerability',
      'upgrade_toxic_bullets', 'upgrade_reduce_debuff_duration',
    ]);
    expect(s.abilities).toEqual([3, 2, 3, 1]);
  });
  it('late', () => {
    const s = stage(r, 'late');
    expect([s.boons, s.spent]).toEqual([29, 32000]);
    expect(s.items).toEqual([
      'upgrade_blitz_bullets', 'upgrade_soaring_spirit', 'upgrade_healbane', 'upgrade_titan_round',
      'upgrade_health_stealing_magic', 'upgrade_imbued_duration_extender', 'upgrade_escalating_exposure',
      'upgrade_toxic_bullets', 'upgrade_reduce_debuff_duration', 'upgrade_tech_defense_shredders',
      'upgrade_ricochet',
    ]);
    expect(s.abilities).toEqual([3, 3, 3, 1]);
  });
  it('full', () => {
    const s = stage(r, 'full');
    expect([s.boons, s.spent]).toEqual([35, 48000]);
    expect(s.items).toEqual([
      'upgrade_blitz_bullets', 'upgrade_boundless_spirit', 'upgrade_healbane', 'upgrade_titan_round',
      'upgrade_tech_overflow', 'upgrade_imbued_duration_extender', 'upgrade_escalating_exposure',
      'upgrade_toxic_bullets', 'upgrade_reduce_debuff_duration', 'upgrade_tech_defense_shredders',
      'upgrade_ricochet', 'upgrade_inhibitor',
    ]);
    expect(s.abilities).toEqual([3, 3, 3, 3]);
  });
});
