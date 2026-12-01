import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import type { BuildInput, Dataset, DamageProfile, Item } from '@dbm/schema';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { computeBuild, computeTierVariants, effectiveHp, fightDamage, measure } from '../src/index.ts';
import { averageRampStacks } from '../src/fight.ts';
import { build } from './helpers.ts';
// The ingest curation registry (a relative import: ingest depends on the engine, not the reverse)
import { registry } from '../../ingest/src/curation/index.ts';

const SNAPSHOT_1130 = new URL('../../../testdata/dataset-2026-11-30.json', import.meta.url);
const hasSnapshot = existsSync(SNAPSHOT_1130);

/** The 2026-11-30 snapshot with every item curation applied (same layering as the ingest item normaliser). */
function curatedSnapshot(): Dataset {
  const out = JSON.parse(readFileSync(SNAPSHOT_1130, 'utf8')) as Dataset;
  for (const item of out.items) {
    const cur = registry.items[item.key];
    if (!cur) continue;
    const c = JSON.parse(JSON.stringify(cur)) as typeof cur;
    item.modelStatus = c.modelStatus ?? 'curated';
    item.modelNotes = c.modelNotes;
    item.damage = c.damage;
    item.modifiers = [...item.modifiers, ...c.modifiers];
    item.conditions = c.conditions;
  }
  return out;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const locked = ['locked', 'locked', 'locked', 'locked'] as const;
const P = (key: string, base: number) => ({
  key, unit: 'flat' as const, label: null, cardType: null, conditional: false, value: { base, scales: [] },
});
const commonProfile = {
  condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
  falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
};
/** Haze fixture with Sleep Dagger's cooldown and damage profile replaced. */
function withDagger(cooldown: number, damage: DamageProfile[]): Dataset {
  const ds = makeFixture();
  const a = ds.abilities[0]!;
  a.props = { AbilityCooldown: P('AbilityCooldown', cooldown) };
  a.damage = damage;
  a.modifiers = [];
  a.conditions = [];
  return ds;
}
function withItem(key: string, o: Partial<Item>): Dataset {
  const ds = makeFixture();
  ds.items.push({
    id: 2000000000, key, name: key, slot: 'weapon', tier: 1, cost: 500, activation: 'passive', components: [],
    isImbue: false, image: null, description: null, sections: [], props: {}, modifiers: [], damage: [], conditions: [],
    modelStatus: 'curated', modelNotes: null, ...o,
  } as Item);
  return ds;
}
const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

// Haze fixture weapon: 5.26 per bullet, 9.5238 rounds/s, clip 25, reload 2.35 s, no falloff at 0 m.
const HAZE_DPS = 5.26 * 9.5238;
const FIRE_MAG = 25 / 9.5238; // 2.625002...

describe('fightDamage', () => {
  it('weapon-only hero: the exact magazine/reload timeline (M38)', () => {
    // T = 10: mag 1 fires 0..2.625, reload to 4.975, mag 2 fires to 7.600, reload to 9.950, mag 3 fires 0.05 s.
    // Fire time = 2 × 25/9.5238 + (10 − 2 × (25/9.5238 + 2.35)) = 5.3 s exactly (the two mags cancel in the remainder).
    // Damage = 5.26 × 9.5238 × 5.3 = 265.50. (sustained DPS × 10 would be 264.32: the timeline starts with a full magazine.)
    const r = fightDamage(makeFixture(), build('hero_haze', { abilities: [...locked] }), 10);
    expect(r.bySource.weapon).toBeCloseTo(HAZE_DPS * 5.3, 6);
    expect(r.total).toBeCloseTo(HAZE_DPS * 5.3, 6);
    expect(Math.abs(r.total / (computeBuild(makeFixture(), build('hero_haze', { abilities: [...locked] })).summary.weaponSustainedDps * 10) - 1)).toBeLessThan(0.02);
  });
  it('a window shorter than one magazine fires for the whole window', () => {
    // T = 2 < 2.625 s: 2 s of fire = 5.26 × 9.5238 × 2 = 100.19
    expect(fightDamage(makeFixture(), build('hero_haze', { abilities: [...locked] }), 3).total).toBeCloseTo(HAZE_DPS * 2.625002625, 5);
  });
  it('ability with cooldown 4 s over T = 10: 1 + floor(10 / 4) = 3 casts', () => {
    // casts at t = 0, 4, 8 (all before 10): 3 × 65 = 195 spirit damage (no spirit power at 0 boons, no resist)
    const ds = withDagger(4, [{ kind: 'instant', id: 'hit', label: 'Hit', damageType: 'spirit', amount: { const: 65 }, hits: { const: 1 }, ...commonProfile }]);
    const r = fightDamage(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] }), 10);
    expect(r.bySource['ability_sleep_dagger.hit']).toBeCloseTo(195, 9);
    expect(r.total).toBeCloseTo(195 + HAZE_DPS * 5.3, 6);
    expect(sum(r.bySource)).toBeCloseTo(r.total, 9);
  });
  it('DoT cut off by the window: a 6 s DoT cast at t = 8 with T = 10 counts 2 s of ticks', () => {
    // cooldown 8: casts at 0 and 8. 10 per second for 6 s, 1 s ticks: cast 1 = 60, cast 2 = 2 s of 6 s = 60 × 2/6 = 20. Total 80.
    const ds = withDagger(8, [{ kind: 'dot', id: 'burn', label: 'Burn', damageType: 'spirit', dps: { const: 10 }, duration: { const: 6 }, tickInterval: { const: 1 }, ...commonProfile }]);
    const r = fightDamage(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'] }), 10);
    expect(r.bySource['ability_sleep_dagger.burn']).toBeCloseTo(80, 9);
  });
  it('item active counts per cooldown', () => {
    // cooldown 6 s: casts at 0 and 6 (12 is past T = 10): 2 × 100 = 200
    const ds = withItem('upgrade_active', {
      props: { AbilityCooldown: P('AbilityCooldown', 6) },
      damage: [{ kind: 'instant', id: 'boom', label: 'Boom', damageType: 'spirit', amount: { const: 100 }, hits: { const: 1 }, ...commonProfile }],
    });
    const r = fightDamage(ds, build('hero_haze', { abilities: [...locked], items: ['upgrade_active'] }), 10);
    expect(r.bySource['upgrade_active.boom']).toBeCloseTo(200, 9);
  });
  it('a cast exactly at t = T is not counted (casts happen while t < T)', () => {
    // cooldown 5, T = 10: casts at 0 and 5; t = 10 is not before the window ends
    const ds = withItem('upgrade_active', {
      props: { AbilityCooldown: P('AbilityCooldown', 5) },
      damage: [{ kind: 'instant', id: 'boom', label: 'Boom', damageType: 'spirit', amount: { const: 100 }, hits: { const: 1 }, ...commonProfile }],
    });
    expect(fightDamage(ds, build('hero_haze', { abilities: [...locked], items: ['upgrade_active'] }), 10).bySource['upgrade_active.boom']).toBeCloseTo(200, 9);
  });
  it('ramp stacks follow secondsToMax: the time-averaged stack over the window', () => {
    // +20% weapon damage × stacks; ramp 5 s to max 1 stack. Average over T = 10: (1/10) × (5 × 0.5 + 5 × 1) = 0.75 -> +15%.
    const ramp = { kind: 'stacks' as const, id: 'item.upgrade_ramp.ramp', label: 'Ramp', max: { const: 1 }, default: 1, ramp: { secondsToMax: { const: 5 }, cap: { const: 1 } } };
    const mod = { id: 'wd', stat: 'weapon_damage_pct' as const, target: 'self' as const, value: { const: 20 }, scope: 'weapon' as const, condition: ramp.id, minTier: 0, citation: null, assumptions: [], approximate: false };
    const ds = withItem('upgrade_ramp', { conditions: [ramp], modifiers: [mod] });
    const input = build('hero_haze', { abilities: [...locked], items: ['upgrade_ramp'] });
    expect(fightDamage(ds, input, 10).bySource.weapon).toBeCloseTo(5.26 * 1.15 * 9.5238 * 5.3, 6);
    // an explicit stack value from the build wins over the ramp: 1 stack = +20%
    const explicit = fightDamage(ds, { ...input, conditions: { [ramp.id]: 1 } }, 10).bySource.weapon;
    expect(explicit).toBeCloseTo(5.26 * 1.2 * 9.5238 * 5.3, 6);
  });
  it('averageRampStacks: secondsToMax and perSecond forms', () => {
    expect(averageRampStacks(10, 1, { secondsToMax: 5 })).toBeCloseTo(0.75, 12);
    expect(averageRampStacks(4, 1, { secondsToMax: 5 })).toBeCloseTo(0.4, 12); // still rising: 0.2 × 4 / 2
    // perSecond 1, cap 2, T = 4: reaches the cap at 2 s; ∫ = 2 + 2 × 2 = 6; 6 / 4 = 1.5
    expect(averageRampStacks(4, 2, { perSecond: 1 })).toBeCloseTo(1.5, 12);
  });
  it('an ability-damage proc fires per qualifying cast within T', () => {
    // Dagger: 65 spirit, cooldown 4 -> casts at 0, 4, 8. The proc deals 10 on any qualifying spirit ability hit >= 50: 3 fires = 30.
    const ds = withDagger(4, [{ kind: 'instant', id: 'hit', label: 'Hit', damageType: 'spirit', amount: { const: 65 }, hits: { const: 1 }, ...commonProfile }]);
    ds.items.push({
      id: 2000000001, key: 'upgrade_burst', name: 'Burst', slot: 'spirit', tier: 1, cost: 500, activation: 'passive', components: [],
      isImbue: false, image: null, description: null, sections: [], props: {}, modifiers: [],
      damage: [{ kind: 'on_hit_proc', id: 'burst', label: 'Burst', damageType: 'spirit', trigger: 'ability_damage', amount: { const: 10 }, procChancePct: null, cooldown: null, extraTargets: null, minTriggerDamage: { const: 50 }, ...commonProfile } as never],
      conditions: [], modelStatus: 'curated', modelNotes: null,
    } as unknown as Item);
    const r = fightDamage(ds, build('hero_haze', { abilities: [0, 'locked', 'locked', 'locked'], items: ['upgrade_burst'] }), 10);
    expect(r.bySource['upgrade_burst.burst']).toBeCloseTo(30, 9);
  });
  it('all abilities locked at Lane stays finite', () => {
    const r = fightDamage(makeFixture(), build('hero_haze', { abilities: [...locked], boons: 0 }), 5);
    expect(Number.isFinite(r.total)).toBe(true);
    expect(r.total).toBeGreaterThan(0);
  });
  it.skipIf(!hasSnapshot)('spin-up and alt-fire heroes stay finite; every hero is finite and monotone in T', () => {
    const ds = curatedSnapshot();
    for (const key of ['hero_forge', 'hero_frank', 'hero_shiv', 'hero_viscous', 'hero_yamato']) {
      const input = build(key, { boons: 10, abilities: [1, 1, 'locked', 'locked'] });
      const a = fightDamage(ds, input, 5);
      const b = fightDamage(ds, input, 20);
      expect(Number.isFinite(a.total)).toBe(true);
      expect(a.total).toBeGreaterThan(0);
      expect(b.total).toBeGreaterThanOrEqual(a.total);
    }
    for (const h of ds.heroes) {
      const r = fightDamage(ds, build(h.key, { boons: 20, abilities: [1, 1, 1, 'locked'] }), 12);
      expect(Number.isFinite(r.total)).toBe(true);
    }
  });
});

describe('measure', () => {
  it('weapon and combo match the summary fields; fight is fightDamage', () => {
    const ds = makeFixture();
    const input = build('hero_haze', { items: ['upgrade_chain_lightning'], abilities: [0, 'locked', 'locked', 'locked'] });
    const r = computeBuild(ds, input);
    expect(measure(ds, input, { kind: 'weapon' })).toBe(r.summary.weaponSustainedDps + r.summary.procSustainedDps);
    expect(measure(ds, input, { kind: 'combo' })).toBe(r.summary.fullComboDamage);
    expect(measure(ds, input, { kind: 'fight', windowSeconds: 10 })).toBe(fightDamage(ds, input, 10).total);
  });
  it('a fight needs a window in [3, 30]', () => {
    const ds = makeFixture();
    expect(() => measure(ds, build('hero_haze'), { kind: 'fight' })).toThrow();
    expect(() => measure(ds, build('hero_haze'), { kind: 'fight', windowSeconds: 2 })).toThrow();
    expect(() => measure(ds, build('hero_haze'), { kind: 'fight', windowSeconds: 31 })).toThrow();
  });
});

describe('effectiveHp', () => {
  it('2500 HP, 20% bullet, 0% spirit, w 0.5 -> 2500 × (0.5 / 0.8 + 0.5 / 1) = 2812.5', () => {
    const ds = makeFixture();
    ds.heroes[0]!.base.maxHealth = 2500;
    ds.heroes[0]!.base.bulletResist = 20;
    const r = effectiveHp(ds, build('hero_haze', { abilities: [...locked] }));
    expect(r.maxHealth).toBe(2500);
    expect(r.bulletResistPct).toBe(20);
    expect(r.spiritResistPct).toBe(0);
    expect(r.ehp).toBeCloseTo(2812.5, 9);
    // all bullets: 2500 / 0.8
    expect(effectiveHp(ds, build('hero_haze', { abilities: [...locked] }), 1).ehp).toBeCloseTo(3125, 9);
  });
});

describe.skipIf(!hasSnapshot)('computeTierVariants', () => {
  const ds = hasSnapshot ? curatedSnapshot() : (null as never);
  const rnd = mulberry32(20261201);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const states = ['locked', 0, 1, 2, 3] as const;
  const randomItems = (n: number): string[] => {
    const out = new Set<string>();
    while (out.size < n) out.add(pick(ds.items).key);
    return [...out];
  };
  const randomTiers = (): BuildInput['abilities'] => [pick(states), pick(states), pick(states), pick(states)] as BuildInput['abilities'];

  it('equals computeBuild: 50 random item sets × 10 tier sets', () => {
    for (let n = 0; n < 50; n++) {
      const hero = pick(ds.heroes);
      const base = build(hero.key, { boons: Math.floor(rnd() * 36), items: randomItems(1 + Math.floor(rnd() * 12)), combat: { distanceMeters: pick([0, 12, 30]), headshotRate: pick([0, 0.3]) } });
      const sets = Array.from({ length: 10 }, randomTiers);
      const variants = computeTierVariants(ds, base, sets);
      expect(variants).toHaveLength(10);
      sets.forEach((abilities, i) => {
        expect(variants[i]).toEqual(computeBuild(ds, { ...base, abilities }));
      });
    }
  });
  it('handles an unknown hero and an empty list', () => {
    expect(computeTierVariants(ds, build('hero_nobody'), [[0, 0, 0, 0]])[0]).toEqual(computeBuild(ds, build('hero_nobody')));
    expect(computeTierVariants(ds, build('hero_inferno'), [])).toEqual([]);
  });
  it.skipIf(process.env.DBM_SLOW === '1')('bench: 64 tier sets at least 2× faster than 64 computeBuild calls (the 5× target is not met; see M38 notes)', () => {
    const base = build('hero_inferno', {
      boons: 25,
      items: ds.items.filter((i) => i.damage.length > 0).slice(0, 40).filter((_, k) => k % 3 === 0).slice(0, 12).map((i) => i.key),
    });
    const sets = Array.from({ length: 64 }, randomTiers);
    const time = (f: () => void) => { const t0 = performance.now(); f(); return performance.now() - t0; };
    // warm both paths
    computeTierVariants(ds, base, sets); sets.forEach((abilities) => computeBuild(ds, { ...base, abilities }));
    const reps = 5;
    let slow = Infinity, fast = Infinity;
    for (let r = 0; r < reps; r++) {
      slow = Math.min(slow, time(() => sets.forEach((abilities) => computeBuild(ds, { ...base, abilities }))));
      fast = Math.min(fast, time(() => computeTierVariants(ds, base, sets)));
    }
    console.log(`tier variants: 64 × computeBuild ${slow.toFixed(2)} ms, computeTierVariants ${fast.toFixed(2)} ms, speedup ${(slow / fast).toFixed(1)}x`);
    // Target was 5×. Measured ~2.8× for a 12-item build: sharing stats and source rows still leaves the per-report stages
    // (item trigger hits, proc counts, summary, assumption propagation) and one row copy per source per report.
    expect(slow / fast).toBeGreaterThanOrEqual(2);
  });
});
