import { describe, expect, it } from 'vitest';
import { computeBuild, effectiveHp, measure } from '@dbm/engine';
import type { BuildInput, Dataset, Modifier } from '@dbm/schema';
import { bestTiers, bruteForce, buildProblem, isItemRelevant, isLegalBuild, isSearchFeasible, relevanceContext, relevantStats, validTierSets } from '../src/index.ts';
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

describe('isSearchFeasible', () => {
  const p = problem({ souls: 9000, minGreen: 1, measure: { kind: 'weapon' } });
  const g = p.candidates.find((c) => c.slot === 'vitality' && c.cost === 800)!;
  const w = p.candidates.find((c) => c.slot === 'weapon' && c.cost === 800)!;
  it('accepts a good build', () => expect(isSearchFeasible(p, [g.key, w.key])).toBe(true));
  it('rejects duplicates', () => expect(isSearchFeasible(p, [g.key, g.key])).toBe(false));
  it('rejects a component with its upgrade', () => {
    const big = p.candidates.find((c) => c.componentsDeep.length > 0 && c.cost <= 3200)!;
    expect(isSearchFeasible(p, [g.key, big.key, big.componentsDeep[0]!])).toBe(false);
  });
  it('rejects over budget', () => {
    const exp = p.candidates.filter((c) => c.cost === 6400 && c.slot !== 'vitality').slice(0, 2);
    expect(isSearchFeasible(p, [g.key, ...exp.map((c) => c.key)])).toBe(false);
  });
  it('rejects too few greens', () => expect(isSearchFeasible(p, [w.key])).toBe(false));
  it('rejects EHP below minEhp', () => {
    const q = problem({ souls: 9000, minEhp: 1000 });
    expect(isSearchFeasible(q, [w.key], 999)).toBe(false);
    expect(isSearchFeasible(q, [w.key], 1000)).toBe(true);
  });
  it('rejects missing locks, too many items and unknown keys', () => {
    const lk = t1('weapon')[0]!.key;
    const q = problem({ souls: 9000, locks: [lk] });
    expect(isSearchFeasible(q, [])).toBe(false);
    expect(isSearchFeasible(q, [lk])).toBe(true);
    expect(isSearchFeasible(p, [g.key, 'upgrade_nope'])).toBe(false);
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
  it('keeps every green item that is not locked or excluded', () => {
    const p = problem({ souls: 48600, measure: { kind: 'weapon' }, minGreen: 3 });
    const kept = new Set(p.candidates.map((c) => c.key));
    for (const g of greens) expect(kept.has(g.key)).toBe(true);
  });
  it('never prunes greens', () => {
    const all = modelled.length;
    const p = problem({ souls: 48600, measure: { kind: 'weapon' } });
    // the live data has nothing to prune for the weapon measure: weapon-slot investment and spirit power feed it
    expect(p.candidates.length).toBeLessThanOrEqual(all);
    expect(p.candidates.some((c) => c.slot === 'vitality')).toBe(true);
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
    const util = { ...withDamage, slot: 'vitality' as const, damage: [], isImbue: false, modifiers: withDamage.modifiers.filter((m) => m.stat === 'melee_damage_pct' || m.stat === 'bullet_speed_pct') };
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
    const sets = p.tierSets;
    expect(sets.length).toBeGreaterThan(10);
    for (const s of sets) expect(s.filter((x) => x !== 'locked').length).toBeLessThanOrEqual(p.unlocks);
  });
  it('bestTiers exhaustive equals the best over all valid tier sets on a fixed build', () => {
    const spec = { kind: 'combo' } as const;
    const sets = p.tierSets;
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
    expect(p.tierSets.some((t) => t.every((x, i) => x === g.abilities[i]))).toBe(true);
  });
  it('hand count: 0 ability points with 2 unlocks gives 11 tier sets', () => {
    // each ability is locked or unlocked at tier 0 (no points to buy a tier); at most 2 unlocked:
    // C(4,0) + C(4,1) + C(4,2) = 1 + 4 + 6 = 11
    const costs: Array<[number, number, number]> = [[1, 2, 5], [1, 2, 5], [1, 2, 5], [1, 2, 5]];
    const sets = validTierSets(costs, 0, 2);
    expect(sets).toHaveLength(11);
    for (const s of sets) expect(s.every((x) => x === 'locked' || x === 0)).toBe(true);
    // 1 point, 1 unlock: locked x4 (1) + one ability at tier 0 or 1 (4 x 2) = 9
    expect(validTierSets(costs, 1, 1)).toHaveLength(9);
  });
  it('validTierSets agrees with the engine: no points or unlocks warning exactly for the listed sets', () => {
    for (const hero of ['hero_inferno', 'hero_haze', 'hero_atlas'])
      for (const souls of [200, 5300, 48600]) {
        const q = problem({ heroKey: hero, souls });
        const listed = new Set(q.tierSets.map((t) => t.join(',')));
        const states = ['locked', 0, 1, 2, 3] as const;
        for (const a of states) for (const b of states) for (const c of states) for (const d of states) {
          const abilities: BuildInput['abilities'] = [a, b, c, d];
          const bad = computeBuild(ds, { heroKey: hero, boons: q.boons, abilities, items: [] }).warnings.some((w) => w.code === 'ability_points_exceeded' || w.code === 'ability_unlocks_exceeded');
          expect(listed.has(abilities.join(',')), `${hero} ${souls} ${abilities.join(',')}`).toBe(!bad);
        }
      }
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
    const sets = toy.tierSets;
    let best = -Infinity;
    for (let mask = 0; mask < 32; mask++) {
      const items = pick.filter((_, i) => (mask >> i) & 1).map((c) => c.key);
      if (!isSearchFeasible(toy, items)) continue;
      for (const s of sets) {
        const v = measure(ds, { heroKey: toy.req.heroKey, boons: toy.boons, abilities: s, items, conditions: {}, combat: toy.req.settings.combat, target: toy.req.settings.target }, { kind: 'weapon' });
        best = Math.max(best, v);
      }
    }
    expect(got.value).toBeCloseTo(best, 9);
    expect(isSearchFeasible(toy, got.items)).toBe(true);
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

describe('isLegalBuild', () => {
  const r = req({ souls: 9000, minGreen: 1 });
  const g = greens.find((i) => i.cost === 800)!;
  const w = t1('weapon')[0]!;
  it('accepts a legal build and ignores pruning', () => {
    const pruned = ds.items.find((i) => i.slot === 'weapon' && i.tier === 1 && !buildProblemKeys(r).has(i.key));
    expect(isLegalBuild(ds, r, [g.key, w.key])).toBe(true);
    if (pruned) expect(isLegalBuild(ds, r, [g.key, pruned.key])).toBe(true);
  });
  it('rejects duplicates, unknown, upgrade+component, over budget, over slots, few greens, missing locks, low EHP', () => {
    const up = modelled.find((i) => i.components.length > 0 && i.cost <= 3200)!;
    expect(isLegalBuild(ds, r, [g.key, g.key])).toBe(false);
    expect(isLegalBuild(ds, r, [g.key, 'upgrade_nope'])).toBe(false);
    expect(isLegalBuild(ds, r, [g.key, up.key, up.components[0]!])).toBe(false);
    const big = modelled.filter((i) => i.cost === 6400).slice(0, 2).map((i) => i.key);
    expect(isLegalBuild(ds, r, [g.key, ...big])).toBe(false);
    expect(isLegalBuild(ds, { ...r, souls: 17999, minGreen: 0 }, Array.from({ length: 10 }, (_, i) => modelled[i]!.key))).toBe(false);
    expect(isLegalBuild(ds, r, [w.key])).toBe(false);
    expect(isLegalBuild(ds, { ...r, locks: [w.key] }, [g.key])).toBe(false);
    expect(isLegalBuild(ds, { ...r, minEhp: 2000 }, [g.key, w.key], 1999)).toBe(false);
    expect(isLegalBuild(ds, { ...r, minEhp: 2000 }, [g.key, w.key], 2000)).toBe(true);
  });
  function buildProblemKeys(rq: ReturnType<typeof req>): Set<string> {
    const p = buildProblem(ds, rq);
    return 'status' in p ? new Set() : new Set(Object.keys(p.byKey));
  }
});

describe('pruning soundness', () => {
  const HEROES = ['hero_inferno', 'hero_haze', 'hero_atlas'];
  const MEASURES = [{ kind: 'weapon' }, { kind: 'combo' }, { kind: 'fight', windowSeconds: 10 }] as const;
  it('an item isItemRelevant rejects leaves the measure unchanged when added to a realistic build', () => {
    let rejectedChecked = 0;
    for (const heroKey of HEROES)
      for (const m of MEASURES)
        for (const souls of [9000, 32000]) {
          const p = problem({ heroKey, souls, minGreen: 3, measure: m });
          const ctx = relevanceContext(ds, heroKey, modelled, false);
          const rejected = modelled.filter((i) => i.slot !== 'vitality' && !isItemRelevant(i, m.kind, ctx));
          const baseItems = [...greens.filter((g) => g.cost === 800).slice(0, 3), ...p.candidates.filter((c) => c.slot !== 'vitality' && c.cost <= 1600).slice(0, 3).map((c) => ds.items.find((i) => i.key === c.key)!)];
          const baseKeys = baseItems.map((i) => i.key);
          const abilities = bestTiers(ds, p, baseKeys, 'greedy').abilities;
          const input = (items: string[]) => ({ heroKey, boons: p.boons, abilities, items, conditions: {}, combat: p.req.settings.combat, target: p.req.settings.target });
          const v0 = measure(ds, input(baseKeys), m);
          for (const x of rejected) {
            if (baseItems.some((b) => b.components.includes(x.key) || x.components.includes(b.key))) continue;
            const v1 = measure(ds, input([...baseKeys, x.key]), m);
            expect(Math.abs(v1 - v0), `${heroKey} ${m.kind} ${souls} ${x.key}`).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(v0)));
            rejectedChecked++;
          }
        }
    console.log('rejected-item checks', rejectedChecked);
  });
  it('brute force over the pruned candidate set equals brute force over the unpruned set', () => {
    const mod = (stat: Modifier['stat'], v: number): Modifier => ({ id: 'm', condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, stat, target: 'self', value: { const: v }, scope: 'all' });
    const base = ds.items.find((i) => i.slot === 'weapon' && i.tier === 1 && i.damage.length === 0)!;
    const mk = (key: string, slot: 'weapon' | 'spirit', cost: 800 | 1600, mods: Modifier[], id: number): Dataset['items'][number] => ({ ...base, key, id, slot, cost, tier: cost === 800 ? 1 : 2, components: [], modifiers: mods, damage: [], conditions: [], isImbue: false, props: {}, modelStatus: 'curated' });
    const extra = [
      mk('upgrade_syn_a', 'weapon', 800, [mod('weapon_damage_pct', 5)], 910001),
      mk('upgrade_syn_b', 'weapon', 800, [mod('weapon_damage_pct', 9)], 910002),
      mk('upgrade_syn_c', 'spirit', 800, [mod('melee_damage_pct', 9)], 910003),
      mk('upgrade_syn_d', 'weapon', 1600, [mod('melee_damage_pct', 9)], 910004),
    ];
    const d2: Dataset = { ...ds, items: [...ds.items, ...extra] };
    const real = [...t1('weapon').filter((i) => i.cost === 800).slice(0, 1), ...t1('spirit').slice(0, 1), ...greens.filter((g) => g.cost === 800).slice(0, 1)].map((i) => i.key);
    const chosen = new Set([...real, ...extra.map((e) => e.key)]);
    const excludes = d2.items.filter((i) => !chosen.has(i.key)).map((i) => i.key);
    let prunedSomething = false;
    for (const m of [{ kind: 'weapon' }, { kind: 'combo' }, { kind: 'fight', windowSeconds: 8 }] as const)
      for (const heroKey of ['hero_inferno', 'hero_haze', 'hero_atlas']) {
        const pr = buildProblem(d2, req({ heroKey, souls: 4800, minGreen: 1, measure: m, excludes }));
        if ('status' in pr) throw new Error(pr.reason);
        const withKeys = (keys: string[]): Problem => {
          const cands = keys.map((key) => {
            const it = d2.items.find((i) => i.key === key)!;
            return { key, slot: it.slot, cost: it.cost, tier: it.tier, componentsDeep: [] as string[] };
          });
          return { ...pr, candidates: cands, byKey: Object.fromEntries(cands.map((c) => [c.key, c])) };
        };
        if (pr.candidates.length < chosen.size) prunedSomething = true;
        const a = bruteForce(d2, withKeys(pr.candidates.map((c) => c.key)));
        const b = bruteForce(d2, withKeys([...chosen]));
        expect(a.value, `${heroKey} ${m.kind}`).toBeCloseTo(b.value, 9);
      }
    expect(prunedSomething).toBe(true);
  });
});
