/**
 * Always-on only (docs/specs/always-on-only.md): the optimiser scores a "conditions off" copy of the dataset and request, and
 * the proof covers exactly that copy.
 */
import { describe, expect, it } from 'vitest';
import { averageRampStacks, measure } from '@dbm/engine';
import type { ConditionDef } from '@dbm/schema';
import { bruteForce, buildProblem, optimise, phase2, scoringView, toInput } from '../src/index.ts';
import type { OptimiseRequest, Problem, Scored } from '../src/index.ts';
import { loadDataset, req, SETTINGS } from './helpers.ts';

const ds = loadDataset();
const NONE: Scored['abilities'] = ['locked', 'locked', 'locked', 'locked'];
const RAMP = 'item.upgrade_intensifying_clip.ramp';
const SLOT = 'item.upgrade_ability_power_shard.slot';
const POINT_BLANK = 'upgrade_close_quarter_combat';
const INTENSIFYING = 'upgrade_intensifying_clip';
const HV_MAG = 'upgrade_high_velocity_mag';
const HS_BOOSTER = 'upgrade_headshot_booster2';
const SHREDDER = 'upgrade_bullet_resist_shredder';

const allDefs = (d: typeof ds): ConditionDef[] => [
  ...d.globalConditions,
  ...d.items.flatMap((i) => i.conditions),
  ...d.abilities.flatMap((a) => a.conditions),
];

describe('scoringView', () => {
  it('off: returns the same objects', () => {
    const r = req();
    const v = scoringView(ds, r);
    expect(v.dataset).toBe(ds);
    expect(v.req).toBe(r);
  });

  it('on: every condition off', () => {
    const v = scoringView(ds, req({ alwaysOnOnly: true, measure: { kind: 'fight', windowSeconds: 10 } }));
    const src = new Map(allDefs(ds).map((d) => [d.id, d] as const));
    const defs = allDefs(v.dataset);
    expect(defs.length).toBe(src.size);
    for (const d of defs) {
      expect(d.kind).not.toBe('context');
      if (d.kind === 'toggle') expect(d.default, d.id).toBe(false);
      if (d.kind === 'stacks') expect(d.default, d.id).toBe(0);
      if (d.kind === 'ability_slot') expect(d).toEqual(src.get(d.id));
    }
    // the ramp is kept for the fight measure
    const ramp = defs.find((d) => d.id === RAMP);
    expect(ramp?.kind === 'stacks' && ramp.ramp !== undefined).toBe(true);
  });

  it('on: user conditions dropped, slot kept', () => {
    const settings = { ...SETTINGS, conditions: { [RAMP]: 1, 'global.target_parried': true, [SLOT]: 2 } };
    const fight = scoringView(ds, req({ alwaysOnOnly: true, settings, measure: { kind: 'fight', windowSeconds: 10 } }));
    expect(fight.req.settings.conditions).toEqual({ [SLOT]: 2 });
    const weapon = scoringView(ds, req({ alwaysOnOnly: true, settings, rampWindowSeconds: 10 }));
    const avg = averageRampStacks(10, 1, { secondsToMax: 2.5 });
    expect(avg).toBeGreaterThan(0);
    expect(avg).toBeLessThan(1);
    // the conditions record takes whole stacks only, so a non-fight measure gets the average as the ramp's default
    expect(weapon.req.settings.conditions).toEqual({ [SLOT]: 2 });
    const rampDef = weapon.dataset.items.flatMap((i) => i.conditions).find((d) => d.id === RAMP);
    expect(rampDef?.kind === 'stacks' ? rampDef.default : NaN).toBeCloseTo(avg, 12);
    const fightRamp = fight.dataset.items.flatMap((i) => i.conditions).find((d) => d.id === RAMP);
    expect(fightRamp?.kind === 'stacks' ? fightRamp.default : NaN).toBe(0);
    // combat and target are unchanged
    expect(weapon.req.settings.combat).toEqual(settings.combat);
    expect(weapon.req.settings.target).toEqual(settings.target);
  });

  it('on: memoised', () => {
    const fight = { kind: 'fight' as const, windowSeconds: 10 };
    expect(scoringView(ds, req({ alwaysOnOnly: true, measure: fight })).dataset).toBe(scoringView(ds, req({ alwaysOnOnly: true, measure: { kind: 'fight', windowSeconds: 20 }, souls: 20000 })).dataset);
    expect(scoringView(ds, req({ alwaysOnOnly: true, rampWindowSeconds: 12 })).dataset).toBe(scoringView(ds, req({ alwaysOnOnly: true, rampWindowSeconds: 12 })).dataset);
  });
});

/** The view's problem, its candidates cut to `keys` (those the pool keeps). */
function restricted(o: Partial<OptimiseRequest>, keys: string[]): { view: ReturnType<typeof scoringView>; p: Problem } {
  const view = scoringView(ds, req({ alwaysOnOnly: true, ...o }));
  const p = buildProblem(view.dataset, view.req);
  if ('status' in p) throw new Error(p.reason);
  return { view, p: { ...p, candidates: p.candidates.filter((c) => keys.includes(c.key)) } };
}

describe('soundness with the option on', () => {
  const keys = [POINT_BLANK, INTENSIFYING, HV_MAG, HS_BOOSTER, SHREDDER];
  for (const measureSpec of [{ kind: 'weapon' as const }, { kind: 'fight' as const, windowSeconds: 10 }]) {
    it(`proven equals brute force (${measureSpec.kind})`, () => {
      const { view, p } = restricted({ souls: 9000, measure: measureSpec }, keys);
      expect(p.candidates.length).toBeGreaterThanOrEqual(3);
      const truth = bruteForce(view.dataset, p).value;
      const res = phase2(view.dataset, p, { items: [HV_MAG], abilities: NONE, value: 0, ehp: 0 }, { deadlineMs: 60_000 });
      expect(res.proven).toBe(true);
      expect(res.best.value).toBeCloseTo(truth, 6);
    });
  }
});

describe('optimise with the option on', () => {
  const base = req({ souls: 9000, timeLimitMs: 20_000 });

  it('scores lower than as-set and relies on nothing', () => {
    const off = optimise(ds, base);
    const on = optimise(ds, { ...base, alwaysOnOnly: true });
    if (off.status === 'infeasible' || on.status === 'infeasible') throw new Error('infeasible');
    expect(on.best.value).toBeLessThan(off.best.value);
    expect(on.conditionsRelied).toEqual([]);
    expect(on.proven).toBe(true);
  });

  it('a stale incumbent is re-scored under the view', () => {
    const off = optimise(ds, base);
    if (off.status === 'infeasible') throw new Error(off.reason);
    const onReq = { ...base, alwaysOnOnly: true };
    const on = optimise(ds, onReq, { incumbent: off.best });
    if (on.status === 'infeasible') throw new Error(on.reason);
    const view = scoringView(ds, onReq);
    const p = buildProblem(view.dataset, view.req);
    if ('status' in p) throw new Error(p.reason);
    expect(on.best.value).toBeCloseTo(measure(view.dataset, toInput(p, on.best.items, on.best.abilities), view.req.measure), 9);
    expect(on.best.value).toBeLessThan(off.best.value);
  });
});
