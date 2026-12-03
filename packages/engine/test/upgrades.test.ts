/**
 * A6 (ruling S8): upgrade deltas. Entry-level `Multiply` (op 'multiply') multiplies the value and every coefficient; a delta whose
 * `Multiply` is only on its Scale stays op 'add': its value adds, and each scale with `multiply: true` multiplies the existing
 * coefficient(s) of the same scale type instead of being appended. Shapes from Puddle Punch and Flawless Advance T3.
 */
import { describe, expect, it } from 'vitest';
import type { Ability, AbilityUpgradeTier, Dataset, DamageProfile, Scale, UpgradeDelta } from '@dbm/schema';
import { Dataset as DatasetSchema } from '@dbm/schema';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { applyUpgradeDelta, computeBuild, conditionThreshold } from '../src/index.ts';
import { applyUpgrades } from '../src/resolve/index.ts';
import type { Owner } from '../src/types.ts';
import { build } from './helpers.ts';

const sc = (type: Scale['type'], coef: number, multiply = false): Scale => ({ type, coef, multiply });
const prop = (key: string, base: number, scales: Scale[]) => ({ key, unit: 'flat' as const, label: null, cardType: null, conditional: false, value: { base, scales } });
const add = (value: number, scales: Scale[] = []): UpgradeDelta => ({ op: 'add', value, scales });

const tier = (t: 1 | 2 | 3, cost: 1 | 2 | 5, d: UpgradeDelta | null | undefined): AbilityUpgradeTier => ({ tier: t, cost, deltas: d ? { Damage: d } : {}, description: null });
function owner(base: { base: number; scales: Scale[] }, deltas: Array<UpgradeDelta | null>, state: number): Owner {
  return {
    kind: 'ability', key: 'x', name: 'X', props: { Damage: prop('Damage', base.base, base.scales) },
    upgrades: [tier(1, 1, deltas[0]), tier(2, 2, deltas[1]), tier(3, 5, deltas[2])],
    state, slot: 1, modelStatus: 'auto', modelNotes: null, conditions: [], damage: [], modifiers: [],
  };
}

describe('A6: scale-only Multiply on an add delta (S8)', () => {
  // Puddle Punch: Damage 20 + 0.6 × melee; T1 +20; T3 −40 with melee scale 0 (Multiply on the scale only)
  const puddle = (state: number) => owner({ base: 20, scales: [sc('melee', 0.6)] }, [add(20), null, add(-40, [sc('melee', 0, true)])], state);
  it('Puddle Punch shape: T1 40 + 0.6 × melee; T3 0 + 0 × melee (not (20 + 20) × −40)', () => {
    const t1 = applyUpgrades(puddle(1), 'Damage');
    expect(t1.base).toBe(40);
    expect(t1.scales).toEqual([sc('melee', 0.6)]);
    const t3 = applyUpgrades(puddle(3), 'Damage');
    expect(t3.base).toBe(0);
    expect(t3.scales).toEqual([sc('melee', 0)]);
    expect(t3.upgraded).toBe(true);
  });

  // Flawless Advance PerfectDamage: 65 + 1.55 × spirit; T3 {+65, spirit 1.15 Multiply on the scale}
  it('Flawless Advance shape: +65 and the spirit coefficient × 1.15 (130 + 1.7825 × spirit)', () => {
    const t3 = applyUpgrades(owner({ base: 65, scales: [sc('spirit', 1.55)] }, [null, null, add(65, [sc('spirit', 1.15, true)])], 3), 'Damage');
    expect(t3.base).toBe(130);
    expect(t3.scales).toHaveLength(1);
    expect(t3.scales[0]!.type).toBe('spirit');
    expect(t3.scales[0]!.coef).toBeCloseTo(1.55 * 1.15, 12);
  });

  it('a multiply scale with no existing scale of its type adds nothing', () => {
    const t1 = applyUpgrades(owner({ base: 10, scales: [sc('spirit', 0.5)] }, [add(5, [sc('melee', 2, true)])], 1), 'Damage');
    expect(t1).toEqual({ base: 15, scales: [sc('spirit', 0.5)], upgraded: true });
  });

  it('multiplies every existing scale of the type (base and appended by an earlier tier), leaves other types alone', () => {
    const o = owner({ base: 10, scales: [sc('spirit', 0.5), sc('duration', 1)] }, [add(0, [sc('spirit', 0.25)]), add(0, [sc('spirit', 2, true)])], 2);
    expect(applyUpgrades(o, 'Damage').scales).toEqual([sc('spirit', 1), sc('duration', 1), sc('spirit', 0.5)]);
  });

  it('in one delta, the multiply scales act on the scales before it; its plain scales append', () => {
    const o = owner({ base: 10, scales: [sc('spirit', 0.5)] }, [add(1, [sc('spirit', 2, true), sc('spirit', 0.3)])], 1);
    expect(applyUpgrades(o, 'Damage')).toEqual({ base: 11, scales: [sc('spirit', 1), sc('spirit', 0.3)], upgraded: true });
  });

  it('entry-level Multiply is unchanged: value and every coefficient × value (Baba Hexing Brew T3)', () => {
    const o = owner({ base: 12, scales: [sc('spirit', 0.13)] }, [null, null, { op: 'multiply', value: 2, scales: [sc('spirit', 2, true)] }], 3);
    expect(applyUpgrades(o, 'Damage')).toEqual({ base: 24, scales: [sc('spirit', 0.26)], upgraded: true });
  });

  it('applyUpgradeDelta is the single step (exported for the optimiser bound)', () => {
    expect(applyUpgradeDelta({ base: 20, scales: [sc('melee', 0.6)] }, add(-40, [sc('melee', 0, true)]))).toEqual({ base: -20, scales: [sc('melee', 0)] });
    expect(applyUpgradeDelta({ base: 20, scales: [sc('melee', 0.6)] }, add(5, [sc('spirit', 1)]))).toEqual({ base: 25, scales: [sc('melee', 0.6), sc('spirit', 1)] });
  });
});

describe('A6 end to end: a Flawless Advance-shaped spirit row at T3', () => {
  const KEY = 'ability_sleep_dagger';
  function ds(): Dataset {
    const d = makeFixture();
    const a = d.abilities[0] as Ability;
    a.props = { Damage: prop('Damage', 40, [sc('spirit', 1)]), AbilityCooldown: prop('AbilityCooldown', 10, []) };
    a.upgrades = [
      { tier: 1, cost: 1, deltas: {}, description: null },
      { tier: 2, cost: 2, deltas: {}, description: null },
      { tier: 3, cost: 5, deltas: { Damage: add(65, [sc('spirit', 1.15, true)]) }, description: null },
    ];
    a.modifiers = [];
    a.conditions = [];
    a.damage = [{
      kind: 'instant', id: 'hit', label: 'Hit', damageType: 'spirit', amount: { prop: 'Damage' }, hits: { const: 1 },
      condition: null, minTier: 0, citation: null, assumptions: [], approximate: false, falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
    } as DamageProfile];
    return DatasetSchema.parse(d);
  }
  it('SP 50: T0 40 + 50 = 90; T3 (40 + 65) + 1.15 × 50 = 162.5', () => {
    const data = ds();
    const at = (tier: 0 | 3) => computeBuild(data, build('hero_haze', {
      abilities: [tier, 'locked', 'locked', 'locked'],
      extra: { spiritPower: 50, weaponDamagePct: 0, fireRatePct: 0 },
      target: { maxHealth: 2500, currentHealthPct: 100, bulletResistPct: 0, spiritResistPct: 0, meleeResistPct: 0, critReductionPct: 0 },
    })).sources.find((s) => s.id === `${KEY}.hit`)!;
    expect(at(0).perUse).toBeCloseTo(90, 9);
    const t3 = at(3);
    expect(t3.perUse).toBeCloseTo(162.5, 9);
    expect(t3.assumptions).toContain('A6');
  });
});

describe('conditionThreshold (M14, Stage 2 review finding 1)', () => {
  const owl = {
    key: 'ability_owl',
    props: {},
    upgrades: [{ deltas: {} }, { deltas: {} }, { deltas: { LowHealthEnemyThresholdPct: { op: 'add', value: 22, scales: [] } } }] as unknown as Ability['upgrades'],
    state: 0,
  };
  it('a const reads as is, with or without an owner', () => {
    expect(conditionThreshold({ const: 15 }, null, 0)).toBe(15);
  });
  it('a prop only an upgrade sets resolves at the owner\'s tier (0 below it)', () => {
    expect(conditionThreshold({ prop: 'LowHealthEnemyThresholdPct' }, { ...owl, state: 3 }, 0)).toBe(22);
    expect(conditionThreshold({ prop: 'LowHealthEnemyThresholdPct' }, { ...owl, state: 2 }, 0)).toBe(0);
  });
  it('a prop with no owner is NaN; spirit scaling reads zero spirit power, boon scaling the boons', () => {
    expect(conditionThreshold({ prop: 'X' }, null, 0)).toBeNaN();
    const o = { key: 'i', props: { X: { key: 'X', value: { base: 10, scales: [{ type: 'spirit', coef: 1 }, { type: 'power_increase', coef: 2 }] } } }, upgrades: [], state: 0 } as never;
    expect(conditionThreshold({ prop: 'X' }, o, 3)).toBe(16);
  });
});
