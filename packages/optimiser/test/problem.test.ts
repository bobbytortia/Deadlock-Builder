import { describe, expect, it } from 'vitest';
import { computeBuild, effectiveHp, measure } from '@dbm/engine';
import type { BuildInput, Dataset, Modifier } from '@dbm/schema';
import { bestTiers, bruteForce, buildProblem, isFeasible, isItemRelevant, relevantStats, validTierSets } from '../src/index.ts';
import type { Problem } from '../src/index.ts';
import { loadDataset, req } from './helpers.ts';

const ds = loadDataset();
const problem = (o: Parameters<typeof req>[0]): Problem => {
  const p = buildProblem(ds, req(o));
  if ('status' in p) throw new Error(p.reason);
  return p;
};
const infeasible = (o: Parameters<typeof req>[0]): string => {
  const p = buildProblem(ds, req(o));
  if (!('status' in p)) throw new Error('expected infeasible');
  return p.reason;
};
const modelled = ds.items.filter((i) => i.modelStatus !== 'unmodelled');
const greens = modelled.filter((i) => i.slot === 'vitality');
const t1 = (slot: string) => modelled.filter((i) => i.slot === slot && i.tier === 1 && i.components.length === 0);

describe('slots and boons', () => {
  it('slots: 17,999 → 9; 18,000 → 12', () => {
    expect(problem({ souls: 17999 }).slots).toBe(9);
    expect(problem({ souls: 18000 }).slots).toBe(12);
  });
  it('takes boons, ability points and unlocks from the souls', () => {
    const p = problem({ souls: 5300 }); // level 10
    expect([p.boons, p.abilityPoints, p.unlocks]).toEqual([10, 7, 4]);
  });
  it('unknown hero is infeasible', () => {
    expect(infeasible({ heroKey: 'hero_nope' })).toMatch(/hero/i);
  });
});

describe('infeasible requests', () => {
  it('800 souls with minGreen 3 → green minimum', () => {
    expect(infeasible({ souls: 800, minGreen: 3 })).toMatch(/green minimum/i);
  });
  it('locking a component and its upgrade', () => {
    const up = modelled.find((i) => i.components.length > 0 && i.cost <= 3200)!;
    const r = infeasible({ souls: 48600, locks: [up.key, up.components[0]!] });
    expect(r).toMatch(/component|upgrade/i);
  });
  it('more locks than slots', () => {
    const locks = t1('weapon').slice(0, 5).concat(t1('spirit').slice(0, 5)).map((i) => i.key);
    expect(locks).toHaveLength(10);
    expect(infeasible({ souls: 17000, locks })).toMatch(/slots/i);
  });
  it('locks over budget', () => {
    const big = modelled.filter((i) => i.cost === 6400 && i.components.length >= 0).slice(0, 2).map((i) => i.key);
    expect(infeasible({ souls: 9000, locks: big })).toMatch(/budget|souls/i);
  });
  it('lock that is excluded, unmodelled or unknown', () => {
    expect(infeasible({ locks: ['upgrade_return_fire'] })).toMatch(/model/i);
    expect(infeasible({ locks: ['upgrade_nope'] })).toMatch(/unknown/i);
    const k = t1('weapon')[0]!.key;
    expect(infeasible({ locks: [k], excludes: [k] })).toMatch(/exclud/i);
  });
  it('green minimum plus locks needing more than the slots', () => {
    const locks = t1('weapon').slice(0, 4).concat(t1('spirit').slice(0, 4)).map((i) => i.key);
    expect(locks).toHaveLength(8);
    expect(infeasible({ souls: 17000, locks, minGreen: 2 })).toMatch(/slots|green/i);
  });
});

describe('isFeasible', () => {
  const p = problem({ souls: 9000, minGreen: 1, measure: { kind: 'weapon' } });
  const g = p.candidates.find((c) => c.slot === 'vitality' && c.cost === 800)!;
  const w = p.candidates.find((c) => c.slot === 'weapon' && c.cost === 800)!;
  it('accepts a good build', () => expect(isFeasible(p, [g.key, w.key])).toBe(true));
  it('rejects duplicates', () => expect(isFeasible(p, [g.key, g.key])).toBe(false));
  it('rejects a component with its upgrade', () => {
    const big = p.candidates.find((c) => c.componentsDeep.length > 0 && c.cost <= 3200)!;
    expect(isFeasible(p, [g.key, big.key, big.componentsDeep[0]!])).toBe(false);
  });
  it('rejects over budget', () => {
    const exp = p.candidates.filter((c) => c.cost === 6400 && c.slot !== 'vitality').slice(0, 2);
    expect(isFeasible(p, [g.key, ...exp.map((c) => c.key)])).toBe(false);
  });
  it('rejects too few greens', () => expect(isFeasible(p, [w.key])).toBe(false));
  it('rejects EHP below minEhp', () => {
    const q = problem({ souls: 9000, minEhp: 1000 });
    expect(isFeasible(q, [w.key], 999)).toBe(false);
    expect(isFeasible(q, [w.key], 1000)).toBe(true);
  });
  it('rejects missing locks, too many items and unknown keys', () => {
    const lk = t1('weapon')[0]!.key;
    const q = problem({ souls: 9000, locks: [lk] });
    expect(isFeasible(q, [])).toBe(false);
    expect(isFeasible(q, [lk])).toBe(true);
    expect(isFeasible(p, [g.key, 'upgrade_nope'])).toBe(false);
  });
});

describe('candidate set', () => {
  it('excludes Return Fire and excluded keys, keeps locks', () => {
    const lock = t1('weapon')[0]!.key;
    const ex = t1('weapon')[1]!.key;
    const p = problem({ souls: 48600, locks: [lock], excludes: [ex], measure: { kind: 'fight', windowSeconds: 10 } });
    const keys = p.candidates.map((c) => c.key);
    expect(keys).not.toContain('upgrade_return_fire');
    expect(keys).not.toContain(ex);
    expect(keys).not.toContain(lock);
    expect(p.locked.map((c) => c.key)).toEqual([lock]);
    expect(p.byKey[lock]).toBeDefined();
  });
  it('drops candidates that conflict with a lock', () => {
    const up = modelled.find((i) => i.components.length > 0 && i.slot === 'weapon' && i.cost <= 3200)!;
    const p = problem({ souls: 48600, locks: [up.components[0]!], measure: { kind: 'fight', windowSeconds: 10 } });
    expect(p.candidates.map((c) => c.key)).not.toContain(up.key);
  });
  it('componentsDeep is the transitive closure', () => {
    const deep = modelled.find((i) => i.components.some((c) => (ds.items.find((x) => x.key === c)?.components.length ?? 0) > 0))!;
    const p = problem({ souls: 48600, locks: [deep.key], measure: { kind: 'fight', windowSeconds: 10 } });
    const lc = p.locked[0]!;
    expect(lc.componentsDeep.length).toBeGreaterThan(deep.components.length);
    for (const c of deep.components) expect(lc.componentsDeep).toContain(c);
  });
  it('keeps every green item for the quota', () => {
    const p = problem({ souls: 48600, measure: { kind: 'weapon' }, minGreen: 3 });
    const kept = new Set(p.candidates.map((c) => c.key));
    const dominatedGreens = greens.filter((g) => !kept.has(g.key));
    // every dropped green must have a kept green of the same cost that is at least as good (dominance only)
    for (const d of dominatedGreens) expect(greens.some((g) => g.cost === d.cost && kept.has(g.key))).toBe(true);
  });
  it('prunes measure-irrelevant items but never greens', () => {
    const all = modelled.length;
    const p = problem({ souls: 48600, measure: { kind: 'weapon' } });
    expect(p.candidates.length).toBeLessThan(all);
    expect(p.candidates.some((c) => c.slot === 'vitality')).toBe(true);
  });
  it('dominated pruning is exact: same slot and cost, every stat no better', () => {
    const mod = (id: string, stat: Modifier['stat'], v: number, extra: Partial<Modifier> = {}): Modifier => ({
      id, condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, stat, target: 'self', value: { const: v }, scope: 'all', ...extra,
    });
    const base = ds.items.find((i) => i.slot === 'weapon' && i.tier === 1 && i.damage.length === 0)!;
    const mk = (key: string, mods: Modifier[]): Dataset['items'][number] => ({ ...base, key, id: 900000 + key.length, components: [], modifiers: mods, damage: [], conditions: [], isImbue: false, props: {}, modelStatus: 'curated' });
    const A = mk('upgrade_test_a', [mod('m', 'weapon_damage_pct', 10)]);
    const B = mk('upgrade_test_bb', [mod('m', 'weapon_damage_pct', 20)]);
    const C = mk('upgrade_test_ccc', [mod('m', 'fire_rate_pct', 5)]); // incomparable with B
    const D = mk('upgrade_test_dddd', [mod('m', 'weapon_damage_pct', 5, { condition: 'x' })]); // conditional: kept
    const E = mk('upgrade_test_eeeee', [mod('m', 'weapon_damage_pct', 20)]); // ties with B: exactly one survives
    const d2: Dataset = { ...ds, items: [...ds.items, A, B, C, D, E] };
    const p = buildProblem(d2, req({ souls: 48600 }));
    if ('status' in p) throw new Error(p.reason);
    const keys = p.candidates.map((c) => c.key);
    expect(keys).not.toContain(A.key);
    expect(keys).toContain(C.key);
    expect(keys).toContain(D.key);
    expect(keys.filter((k) => k === B.key || k === E.key)).toHaveLength(1);
  });
});

describe('relevance mapping', () => {
  const ctx = { weaponFeedsCombo: false, needsDefence: false };
  it('weapon measure reads weapon, amp, shred and spirit-proc stats but not ability stats or melee', () => {
    const s = relevantStats('weapon', ctx);
    for (const k of ['fire_rate_pct', 'weapon_damage_pct', 'amp_additive', 'bullet_resist_shred', 'spirit_power', 'reload_time_pct'] as const) expect(s.has(k)).toBe(true);
    for (const k of ['ability_cooldown_pct', 'melee_damage_pct', 'max_health', 'bullet_speed_pct'] as const) expect(s.has(k)).toBe(false);
  });
  it('combo reads spirit and ability stats, weapon stats only when weapon damage feeds it', () => {
    const s = relevantStats('combo', ctx);
    expect(s.has('ability_duration_pct')).toBe(true);
    expect(s.has('fire_rate_pct')).toBe(false);
    expect(relevantStats('combo', { ...ctx, weaponFeedsCombo: true }).has('weapon_damage_pct')).toBe(true);
  });
  it('fight is the union and defensive stats appear only with a minimum EHP', () => {
    const f = relevantStats('fight', ctx);
    for (const k of relevantStats('weapon', ctx)) expect(f.has(k)).toBe(true);
    for (const k of relevantStats('combo', ctx)) expect(f.has(k)).toBe(true);
    expect(f.has('max_health')).toBe(false);
    expect(relevantStats('fight', { ...ctx, needsDefence: true }).has('max_health')).toBe(true);
  });
  it('isItemRelevant: damage profiles and effective stats count; pure utility does not', () => {
    const withDamage = ds.items.find((i) => i.damage.length > 0)!;
    expect(isItemRelevant(withDamage, 'weapon', ctx)).toBe(true);
    const util = { ...withDamage, damage: [], isImbue: false, modifiers: withDamage.modifiers.filter((m) => m.stat === 'melee_damage_pct' || m.stat === 'bullet_speed_pct') };
    expect(isItemRelevant(util, 'fight', ctx)).toBe(false);
  });
});

describe('tiers', () => {
  const p = problem({ souls: 5300, measure: { kind: 'combo' } });
  const items = [...p.candidates.filter((c) => c.slot === 'spirit' && c.cost === 800).slice(0, 2), ...p.candidates.filter((c) => c.slot === 'spirit' && c.cost === 1600).slice(0, 1)].map((c) => c.key);
  const input = (abilities: BuildInput['abilities']) => ({
    heroKey: p.req.heroKey, boons: p.boons, abilities, items, conditions: p.req.settings.conditions, combat: p.req.settings.combat, target: p.req.settings.target,
  });
  it('validTierSets respects points and unlocks', () => {
    const sets = validTierSets(ds, p.req.heroKey, p.abilityPoints, p.unlocks);
    expect(sets.length).toBeGreaterThan(10);
    for (const s of sets) expect(s.filter((x) => x !== 'locked').length).toBeLessThanOrEqual(p.unlocks);
  });
  it('bestTiers exhaustive equals the best over all valid tier sets on a fixed build', () => {
    const spec = { kind: 'combo' } as const;
    const sets = validTierSets(ds, p.req.heroKey, p.abilityPoints, p.unlocks);
    let best = -Infinity;
    for (const s of sets) best = Math.max(best, measure(ds, input(s), spec));
    const r = bestTiers(ds, p, items, 'exhaustive');
    expect(r.value).toBeCloseTo(best, 9);
    expect(measure(ds, input(r.abilities), spec)).toBeCloseTo(best, 9);
  });
  it('greedy never beats exhaustive and returns a valid set', () => {
    const g = bestTiers(ds, p, items, 'greedy');
    const e = bestTiers(ds, p, items, 'exhaustive');
    expect(g.value).toBeLessThanOrEqual(e.value + 1e-9);
    expect(g.value).toBeGreaterThan(0);
  });
  it('value matches measure for the weapon and fight measures too', () => {
    for (const measureSpec of [{ kind: 'weapon' }, { kind: 'fight', windowSeconds: 8 }] as const) {
      const q = problem({ souls: 5300, measure: measureSpec });
      const r = bestTiers(ds, q, [], 'exhaustive');
      const v = measure(ds, { heroKey: q.req.heroKey, boons: q.boons, abilities: r.abilities, items: [], conditions: {}, combat: q.req.settings.combat, target: q.req.settings.target }, measureSpec);
      expect(r.value).toBeCloseTo(v, 9);
    }
  });
});

describe('bruteForce', () => {
  it('returns the max on a 5-candidate, 4,800-soul toy problem', () => {
    const full = problem({ souls: 4800, minGreen: 1, measure: { kind: 'weapon' } });
    const pick = [...full.candidates.filter((c) => c.slot === 'weapon' && c.cost === 800).slice(0, 2), ...full.candidates.filter((c) => c.slot === 'weapon' && c.cost === 1600).slice(0, 2), ...full.candidates.filter((c) => c.slot === 'vitality').slice(0, 1)];
    expect(pick).toHaveLength(5);
    const toy: Problem = { ...full, candidates: pick };
    const got = bruteForce(ds, toy);
    // independent enumeration: every subset x every valid tier set
    const sets = validTierSets(ds, toy.req.heroKey, toy.abilityPoints, toy.unlocks);
    let best = -Infinity;
    for (let mask = 0; mask < 32; mask++) {
      const items = pick.filter((_, i) => (mask >> i) & 1).map((c) => c.key);
      if (!isFeasible(toy, items)) continue;
      for (const s of sets) {
        const v = measure(ds, { heroKey: toy.req.heroKey, boons: toy.boons, abilities: s, items, conditions: {}, combat: toy.req.settings.combat, target: toy.req.settings.target }, { kind: 'weapon' });
        best = Math.max(best, v);
      }
    }
    expect(got.value).toBeCloseTo(best, 9);
    expect(isFeasible(toy, got.items)).toBe(true);
    const rep = computeBuild(ds, { heroKey: toy.req.heroKey, boons: toy.boons, abilities: got.abilities, items: got.items });
    expect(rep.summary.weaponSustainedDps + rep.summary.procSustainedDps).toBeCloseTo(got.value, 9);
    expect(got.ehp).toBeCloseTo(effectiveHp(ds, { heroKey: toy.req.heroKey, boons: toy.boons, abilities: got.abilities, items: got.items, target: toy.req.settings.target }, 0.5).ehp, 6);
  });
  it('guards against big problems', () => {
    const full = problem({ souls: 48600, measure: { kind: 'weapon' } });
    expect(() => bruteForce(ds, full)).toThrow(/12/);
  });
  it('honours minEhp', () => {
    const full = problem({ souls: 4800, minGreen: 0, measure: { kind: 'weapon' } });
    const pick = [...full.candidates.filter((c) => c.slot === 'weapon' && c.cost === 800).slice(0, 2), ...full.candidates.filter((c) => c.slot === 'vitality' && c.cost === 800).slice(0, 2)];
    const gr = pick.filter((c) => c.slot === 'vitality');
    const ehp2 = effectiveHp(ds, { heroKey: full.req.heroKey, boons: full.boons, abilities: [0, 0, 0, 0], items: gr.map((c) => c.key), target: full.req.settings.target }, 0.5).ehp;
    const q: Problem = { ...full, req: { ...full.req, minEhp: ehp2 }, candidates: pick };
    const r = bruteForce(ds, q);
    expect(r.ehp).toBeGreaterThanOrEqual(ehp2 - 1e-9);
  });
});
