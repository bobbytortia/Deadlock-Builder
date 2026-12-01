import { describe, expect, it } from 'vitest';
import { measure } from '@dbm/engine';
import type { BuildInput } from '@dbm/schema';
import { bestTiers, buildProblem, exactScore, preferTiers, toInput } from '../src/index.ts';
import type { Problem } from '../src/index.ts';
import { loadDataset, req } from './helpers.ts';

type Abilities = BuildInput['abilities'];
const ds = loadDataset();
const problem = (o: Parameters<typeof req>[0]): Problem => {
  const p = buildProblem(ds, req(o));
  if ('status' in p) throw new Error(p.reason);
  return p;
};
const unlocked = (a: Abilities): number => a.filter((x) => x !== 'locked').length;

/**
 * Every tier set's value, the exact maximum, the set the old rule picked (the first maximum in `tierSets` order, which lists
 * locked sets first) and the most unlocks any set with exactly the maximum value has.
 */
function tie(p: Problem, items: string[]) {
  const vals = p.tierSets.map((a) => measure(ds, toInput(p, items, a), p.req.measure));
  const max = Math.max(...vals);
  const old = p.tierSets[vals.indexOf(max)]!;
  const mostUnlocks = Math.max(...p.tierSets.filter((_, i) => vals[i] === max).map(unlocked));
  return { max, old, mostUnlocks };
}

// Haze Mid fight: a live run's best build. The fight measure gains nothing from abilities 2-4, so the old rule showed
// "0 / – / – / –" at Level 23.
const HAZE_MID = [
  'upgrade_close_range', 'upgrade_improved_spirit', 'upgrade_magic_shield', 'upgrade_titan_round', 'upgrade_phantom_strike', 'upgrade_acolytes_glove',
  'upgrade_endurance', 'upgrade_extra_charge', 'upgrade_high_velocity_mag', 'upgrade_active_reload', 'upgrade_intensifying_clip',
];

describe('tier ties break toward unlocking (final review I3)', () => {
  it('preferTiers: more unlocks first, then more points, then equal', () => {
    const costs = [[1, 2, 5], [1, 2, 5], [1, 2, 5], [1, 2, 5]] as const;
    expect(preferTiers(costs, [0, 0, 'locked', 'locked'], [3, 'locked', 'locked', 'locked'])).toBeLessThan(0);
    expect(preferTiers(costs, [1, 0, 'locked', 'locked'], [0, 0, 'locked', 'locked'])).toBeLessThan(0);
    expect(preferTiers(costs, ['locked', 'locked', 'locked', 'locked'], [0, 'locked', 'locked', 'locked'])).toBeGreaterThan(0);
    expect(preferTiers(costs, [1, 0, 'locked', 'locked'], [0, 1, 'locked', 'locked'])).toBe(0);
  });

  it('Haze Mid fight: same value as before, more abilities unlocked', () => {
    const p = problem({ heroKey: 'hero_haze', souls: 18_000, measure: { kind: 'fight', windowSeconds: 10 }, minGreen: 3, bulletShare: 0.5 });
    const t = tie(p, HAZE_MID);
    expect(unlocked(t.old)).toBeLessThan(t.mostUnlocks); // a real tie the old rule resolved toward locked
    const b = bestTiers(ds, p, HAZE_MID, 'exhaustive');
    expect(b.value).toBe(t.max);
    expect(unlocked(b.abilities)).toBe(t.mostUnlocks);
    const s = exactScore(ds, p, HAZE_MID)!;
    expect(s.value).toBe(t.max);
    expect(unlocked(s.abilities)).toBe(t.mostUnlocks);
  });

  it('Haze Mid fight under an EHP floor every set meets: same value, more unlocked', () => {
    const p = problem({ heroKey: 'hero_haze', souls: 18_000, measure: { kind: 'fight', windowSeconds: 10 }, minGreen: 3, bulletShare: 0.5, minEhp: 1 });
    const t = tie(p, HAZE_MID);
    const s = exactScore(ds, p, HAZE_MID)!;
    expect(s.value).toBe(t.max);
    expect(unlocked(s.abilities)).toBe(t.mostUnlocks);
  });

  it('Infernus Late weapon DPS: abilities never move the measure, so every slot is unlocked', () => {
    const p = problem({ heroKey: 'hero_inferno', souls: 32_000, measure: { kind: 'weapon' }, minGreen: 3 });
    const items = ['upgrade_titan_round', 'upgrade_active_reload', 'upgrade_intensifying_clip', 'upgrade_endurance', 'upgrade_critshot'];
    const t = tie(p, items);
    const b = bestTiers(ds, p, items, 'exhaustive');
    expect(b.value).toBe(t.max);
    expect(unlocked(t.old)).toBe(0);
    expect(unlocked(b.abilities)).toBe(Math.min(4, p.unlocks));
  });
});
