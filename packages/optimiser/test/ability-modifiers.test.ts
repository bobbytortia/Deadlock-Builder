/**
 * Ability pass Stage 3, Task 2 (M56): the engine reads an ability's stat modifiers as an item's (same owner path), the relevance
 * filter keeps the items an ability's buff can meet, and the always-on view treats an ability's toggle and ramp as an item's.
 * The bound's own soundness cases are in `soundness.test.ts` and `bound-property.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { computeBuild, measure } from '@dbm/engine';
import type { ConditionDef, Dataset } from '@dbm/schema';
import { buildProblem, isItemRelevant, optimise, relevanceContext, scoringView, toInput } from '../src/index.ts';
import { loadDataset, req, SETTINGS } from './helpers.ts';
import { MODS_HERO, MOD_IDS, mapAbility, withAbilityModifiers } from './abilityForms.ts';

const ds = loadDataset();
const data = withAbilityModifiers(ds);
const FIRE_RATE_ITEM = 'upgrade_rapid_rounds'; // a weapon item with one modifier (fire rate) and no damage rows

describe('engine: an ability modifier is read as an item modifier is (M56, step 1 of Task 2)', () => {
  it('the same modifiers owned by an item or by an ability at the matching tier give the same fire rate, shred and cooldown', () => {
    // the ability's modifiers, props and conditions moved to an item (the item has no tiers, so the ability is at tier 3 and the
    // item carries its tier-3 props); the stacks, toggle and shred are all minTier 0 or 1 here
    const ability = data.abilities.find((a) => a.key === 'ability_incendiary_projectile')!;
    const dash = data.abilities.find((a) => a.key === 'ability_flame_dash')!;
    const pr = (a: typeof ability, k: string, tier: number): number => {
      let v = a.props[k]!.value.base;
      for (let t = 0; t < tier; t++) { const d = a.upgrades[t]?.deltas[k]; if (d) v += d.value; }
      return v;
    };
    const asItem: Dataset = {
      ...ds,
      items: ds.items.map((i) => (i.key !== FIRE_RATE_ITEM ? i : {
        ...i,
        props: {
          FireRate: { ...ability.props.FireRate!, value: { base: pr(ability, 'FireRate', 3), scales: [] } },
          ShredPct: { ...dash.props.ShredPct!, value: { base: pr(dash, 'ShredPct', 3), scales: [{ type: 'spirit', coef: 0.05, multiply: false }] } },
        },
        conditions: [...ability.conditions, ...dash.conditions],
        modifiers: [...ability.modifiers.filter((m) => m.id === 'fire_rate'), ...dash.modifiers.filter((m) => m.id === 'shred')].map((m) => ({ ...m, minTier: 0 })),
      })),
    };
    const settings = { [MOD_IDS.stacks]: 3 };
    const p = buildProblem(data, req({ heroKey: MODS_HERO, souls: 9000, measure: { kind: 'combo' } }));
    if ('status' in p) throw new Error(p.reason);
    const viaAbility = computeBuild(data, { ...toInput(p, [], [3, 3, 3, 3]), conditions: settings });
    const viaItem = computeBuild(asItem, { ...toInput(p, [FIRE_RATE_ITEM], ['locked', 'locked', 'locked', 'locked']), conditions: settings });
    // fire rate: 4 per stack × 3 (the item's own +fire rate prop was replaced)
    expect(viaAbility.stats.fire_rate_pct.value).toBeCloseTo(12, 9);
    expect(viaItem.stats.fire_rate_pct.value).toBeCloseTo(12, 9);
    // the shred of the item, with no spirit power in the item build, is the ability's own 12 at tier 3 (8 + 4) + 0.05 × SP
    expect(viaItem.stats.spirit_resist_shred.value).toBeCloseTo(12 + 0.05 * viaItem.stats.spirit_power.value, 9);
    expect(viaAbility.stats.spirit_resist_shred.value).toBeCloseTo(12 + 0.05 * viaAbility.stats.spirit_power.value, 9);
  });

  it('tier gating: a modifier below its tier counts nothing, a locked ability counts nothing', () => {
    const p = buildProblem(data, req({ heroKey: MODS_HERO, souls: 9000, measure: { kind: 'combo' } }));
    if ('status' in p) throw new Error(p.reason);
    const at = (abilities: Parameters<typeof toInput>[2]) => computeBuild(data, toInput(p, [], abilities)).stats;
    expect(at([0, 'locked', 'locked', 'locked']).fire_rate_pct.value).toBe(0); // from T1
    expect(at([1, 'locked', 'locked', 'locked']).fire_rate_pct.value).toBeCloseTo(8, 9); // 4 × 2 stacks (the default)
    expect(at(['locked', 'locked', 'locked', 'locked']).weapon_damage_pct.value).toBe(0);
    expect(at([2, 'locked', 'locked', 'locked']).weapon_damage_pct.value).toBeCloseTo(20, 9); // 12 + 8 from the T2 delta
  });
});

describe('relevance: items an ability modifier can meet are kept (M56)', () => {
  const item = ds.items.find((i) => i.key === FIRE_RATE_ITEM)!;
  it('a fire rate item is not relevant to the combo of a spirit hero, until one of its abilities gives fire rate', () => {
    expect(isItemRelevant(item, 'combo', relevanceContext(ds, MODS_HERO, [], false))).toBe(false); // today's data: Infernus has no modifiers
    const ctx = relevanceContext(data, MODS_HERO, [], false);
    expect(ctx.abilityGivenStats?.has('fire_rate_pct')).toBe(true);
    expect(isItemRelevant(item, 'combo', ctx)).toBe(true);
    expect(isItemRelevant(item, 'fight', ctx)).toBe(true);
  });
  it('the item stays in the problem\'s candidates', () => {
    const inPool = (d: Dataset): boolean => {
      const p = buildProblem(d, req({ heroKey: MODS_HERO, souls: 9000, measure: { kind: 'combo' } }));
      if ('status' in p) throw new Error(p.reason);
      return p.candidates.some((c) => c.key === FIRE_RATE_ITEM);
    };
    // (with the whole pool the bullet procs already pull weapon stats into the combo, so only the new data is asserted)
    expect(inPool(data)).toBe(true);
  });
  it('another hero\'s relevance is unchanged (only the hero\'s own abilities count)', () => {
    expect(relevanceContext(data, 'hero_bebop', [], false).abilityGivenStats?.size).toBe(0);
  });
});

describe('always-on only: an ability\'s toggle is off and its ramp follows M38, as an item\'s does (M56)', () => {
  it('the toggle is off in the view, so the buff does not count; the user\'s ability toggle setting is dropped', () => {
    const view = scoringView(data, req({ heroKey: MODS_HERO, alwaysOnOnly: true, measure: { kind: 'weapon' }, settings: { ...SETTINGS, conditions: { [MOD_IDS.buffed]: true } } }));
    expect(view.req.settings.conditions).toEqual({});
    const d = view.dataset.abilities.find((a) => a.key === 'ability_incendiary_projectile')!;
    expect(d.conditions.find((c) => c.id === MOD_IDS.buffed)).toMatchObject({ kind: 'toggle', default: false });
    const p = buildProblem(view.dataset, view.req);
    if ('status' in p) throw new Error(p.reason);
    const input = toInput(p, [], [3, 'locked', 'locked', 'locked']);
    const on = computeBuild(data, input).stats.weapon_damage_pct.value;
    const off = computeBuild(view.dataset, input).stats.weapon_damage_pct.value;
    expect(on).toBeCloseTo(20, 9);
    expect(off).toBe(0);
  });
  it('a stored ramp on an ability\'s stacks condition becomes its average over the window (the smallest over the tiers), as an item\'s does', () => {
    const ramped = mapAbility(data, 'ability_incendiary_projectile', (a) => {
      a.conditions = a.conditions.map((c) => (c.kind === 'stacks' ? { ...c, ramp: { secondsToMax: { const: 10 }, cap: { const: 4 } } } as ConditionDef : c));
    });
    const view = scoringView(ramped, req({ heroKey: MODS_HERO, alwaysOnOnly: true, measure: { kind: 'combo' }, rampWindowSeconds: 10 }));
    const c = view.dataset.abilities.find((a) => a.key === 'ability_incendiary_projectile')!.conditions.find((x) => x.id === MOD_IDS.stacks)!;
    expect(c.kind === 'stacks' && c.default).toBeGreaterThan(0);
    expect(c.kind === 'stacks' && c.default).toBeLessThan(4);
    // the fight keeps the ramp (M38) and leaves the default 0
    const fight = scoringView(ramped, req({ heroKey: MODS_HERO, alwaysOnOnly: true, measure: { kind: 'fight', windowSeconds: 10 } }));
    const f = fight.dataset.abilities.find((a) => a.key === 'ability_incendiary_projectile')!.conditions.find((x) => x.id === MOD_IDS.stacks)!;
    expect(f.kind === 'stacks' && f.default).toBe(0);
  });
  it('the proof covers what is scored: optimise with alwaysOnOnly on the modifier hero is proven and lists no condition', { timeout: 120_000 }, () => {
    for (const kind of ['weapon', 'combo'] as const) {
      const r = optimise(data, req({ heroKey: MODS_HERO, souls: 3000, measure: { kind }, alwaysOnOnly: true, timeLimitMs: 60_000 }));
      if (r.status === 'infeasible') throw new Error(r.reason);
      expect(r.proven).toBe(true);
      expect(r.conditionsRelied).toEqual([]);
      expect(Number.isFinite(measure(scoringView(data, req({ heroKey: MODS_HERO, alwaysOnOnly: true, measure: { kind } })).dataset, toInput(buildProblem(data, req({ heroKey: MODS_HERO, souls: 3000, measure: { kind } })) as never, r.best.items, r.best.abilities), { kind }))).toBe(true);
    }
  });
});
