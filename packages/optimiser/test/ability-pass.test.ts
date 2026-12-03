/**
 * Ability pass, Task 11: the M40 bound stays at least the true optimum with the curated ability rows (channel dots, zone dots
 * and pulses, multi-hit instants, percent-of-health bleeds, toggle-gated rows). Brute force over restricted pools at Lane
 * (3,000) and Early (9,000) souls, the fight measure with each build type (M43).
 */
import { describe, expect, it } from 'vitest';
import { effectiveHp } from '@dbm/engine';
import type { BuildType, Dataset, MeasureSpec } from '@dbm/schema';
import { bestTiers, boundWith, buildProblem, compatible, conditionsRelied, isSearchFeasible, optimise, prepareBound, toInput } from '../src/index.ts';
import type { OptimiseRequest, Problem } from '../src/index.ts';
import { loadDataset, req, SETTINGS } from './helpers.ts';

const ds = loadDataset();

function restricted(data: Dataset, o: Partial<OptimiseRequest>, keys: string[]): Problem {
  const p = buildProblem(data, req(o));
  if ('status' in p) throw new Error(p.reason);
  return { ...p, candidates: p.candidates.filter((c) => keys.includes(c.key)) };
}

function truthOver(data: Dataset, p: Problem, partial: string[]): number {
  let best = -Infinity;
  const n = p.candidates.length;
  for (let mask = 0; mask < 1 << n; mask++) {
    const items = p.candidates.filter((_, i) => (mask >> i) & 1).map((c) => c.key);
    if (!partial.every((k) => items.includes(k)) || !isSearchFeasible(p, items)) continue;
    const { abilities, value } = bestTiers(data, p, items, 'exhaustive');
    const ehp = effectiveHp(data, toInput(p, items, abilities), p.req.bulletShare).ehp;
    if (!isSearchFeasible(p, items, ehp)) continue;
    best = Math.max(best, value);
  }
  return best;
}

const LANE_POOL = ['upgrade_improved_spirit', 'upgrade_high_velocity_mag', 'upgrade_magic_burst', 'upgrade_arcane_extension', 'upgrade_magic_tempo', 'upgrade_magic_vulnerability'];
const EARLY_POOL = ['upgrade_improved_spirit', 'upgrade_arcane_extension', 'upgrade_imbued_duration_extender', 'upgrade_cooldown_reduction', 'upgrade_chain_lightning', 'upgrade_magic_vulnerability'];

const HEROES: Array<{ hero: string; name: string; conditions?: Record<string, boolean> }> = [
  { hero: 'hero_gigawatt', name: 'Seven (Lightning Ball zone, Storm Cloud channel and lock)' },
  { hero: 'hero_ghost', name: 'Lady Geist (Life Drain, Malice shards)' },
  { hero: 'hero_dynamo', name: 'Dynamo (Singularity channel and lock, T3 max-health)' },
  { hero: 'hero_bebop', name: 'Bebop (Hyper Beam channel, M49 weapon lock)' },
  { hero: 'hero_krill', name: 'Mo & Krill (Combo channel, M49 weapon lock)' },
  { hero: 'hero_yamato', name: 'Yamato (Power Slash charge-up lock every 8-12 s)' },
  { hero: 'hero_forge', name: 'McGinnis (Mini Turret zone)' },
  { hero: 'hero_unicorn', name: 'Celeste (Light Eater floor)' },
  { hero: 'hero_baba', name: "Baba (Baba's Brew burn toggle, default on)" },
  { hero: 'hero_frank', name: 'Victor (Shocking Reanimation toggle on)', conditions: { 'ability.ability_frank_revive.just_revived': true } },
];

describe('M40 bound with the curated ability rows', () => {
  it('the M40.1 preconditions hold for every hero (no ability modifiers, coefficients >= 0)', () => {
    for (const h of ds.heroes) {
      const p = buildProblem(ds, req({ heroKey: h.key, souls: 9000, measure: { kind: 'fight', windowSeconds: 10 } }));
      if ('status' in p) throw new Error(p.reason);
      const prep = prepareBound(ds, p);
      expect(prep.reasons, h.key).toEqual([]);
      expect(prep.ok, h.key).toBe(true);
    }
    expect(ds.abilities.every((a) => a.modifiers.length === 0 || a.modelStatus === 'auto')).toBe(true);
  });

  for (const { hero, name, conditions } of HEROES) {
    it(`${name}: bound >= brute force, fight 10 s, any / gun / spirit, Lane and Early`, { timeout: 300_000 }, () => {
      const settings = { ...SETTINGS, conditions: conditions ?? {} };
      let worst = Infinity; // min bound / truth over the checks with truth > 0: >= 1, and finite
      for (const [souls, pool] of [[3000, LANE_POOL], [9000, EARLY_POOL]] as const) {
        for (const damage of ['any', 'gun', 'spirit'] as BuildType[]) {
          const spec: MeasureSpec = { kind: 'fight', windowSeconds: 10, damage };
          const p = restricted(ds, { heroKey: hero, souls, measure: spec, settings }, [...pool]);
          const prep = prepareBound(ds, p);
          expect(prep.ok).toBe(true);
          for (const partial of [[], [pool[0]!], [pool[3]!]]) {
            const truth = truthOver(ds, p, partial);
            if (truth === -Infinity) continue;
            const ub = boundWith(prep, partial, compatible(p, partial));
            expect(Number.isFinite(ub), `${hero} ${souls} ${damage}: a finite bound`).toBe(true);
            expect(ub, `${hero} ${souls} ${damage} [${partial.join(',')}]`).toBeGreaterThanOrEqual(truth - 1e-9 * Math.max(1, Math.abs(truth)));
            if (damage !== 'gun') expect(truth, `${hero} ${souls} ${damage}`).toBeGreaterThan(0);
            if (truth > 0) worst = Math.min(worst, ub / truth);
          }
        }
      }
      expect(worst).toBeGreaterThanOrEqual(1 - 1e-9);
    });
  }
});

describe('conditionsRelied reads the unlocked abilities\' conditions (Stage 2 review, finding 2)', () => {
  const at = (pct: number, o: Partial<OptimiseRequest> = {}) =>
    req({ heroKey: 'hero_deadpack', souls: 3000, measure: { kind: 'fight', windowSeconds: 10 }, settings: { ...SETTINGS, target: { ...SETTINGS.target, currentHealthPct: pct } }, ...o });
  const LOW = /^Close The Deal: assumes target health below 50% \(your setting: 20%\)$/;

  it('Deadman Danny at 20% target health: the result relies on Close The Deal\'s low-health bonus; at 100% it does not', () => {
    const low = optimise(ds, at(20, { timeLimitMs: 3000 }));
    if (low.status === 'infeasible') throw new Error(low.reason);
    expect(low.best.abilities[3]).not.toBe('locked');
    expect(low.conditionsRelied.some((l) => LOW.test(l))).toBe(true);
    const full = optimise(ds, at(100, { timeLimitMs: 3000 }));
    if (full.status === 'infeasible') throw new Error(full.reason);
    expect(full.conditionsRelied.some((l) => l.startsWith('Close The Deal:'))).toBe(false);
  });

  it('a locked ability\'s conditions are not read; Guided Owl\'s execute threshold resolves at its tier', () => {
    const p = buildProblem(ds, at(20));
    if ('status' in p) throw new Error(p.reason);
    const locked = conditionsRelied(ds, p, { items: [], abilities: [0, 0, 0, 'locked'], value: 0, ehp: 0 });
    expect(locked.some((l) => l.startsWith('Close The Deal:'))).toBe(false);
    const owl = (pct: number) => {
      const q = buildProblem(ds, req({ heroKey: 'hero_orion', souls: 3000, measure: { kind: 'fight', windowSeconds: 10 }, settings: { ...SETTINGS, target: { ...SETTINGS.target, currentHealthPct: pct } } }));
      if ('status' in q) throw new Error(q.reason);
      return conditionsRelied(ds, q, { items: [], abilities: [0, 0, 0, 3], value: 0, ehp: 0 });
    };
    expect(owl(20)).toContain('Guided Owl: assumes target health below 22% (your setting: 20%)');
    expect(owl(100).some((l) => l.startsWith('Guided Owl:'))).toBe(false);
  });
});
