import { describe, expect, it } from 'vitest';
import { autoClassify, lowerSnake } from '../src/auto-classify.ts';
import { newReportSink } from '../src/errors.ts';
import { normaliseProps, type CardMetaMap } from '../src/normalise/props.ts';

const classify = (raw: Record<string, unknown>, cards: CardMetaMap, upgrades: Parameters<typeof autoClassify>[1] = []) => {
  const props = normaliseProps('x', raw, cards, newReportSink());
  return autoClassify(props, upgrades, cards);
};
const tech = (label: string) => ({ label, cardType: 'tech_damage', conditional: false });

describe('autoClassify', () => {
  it('Napalm-like Damage (tech_damage) → instant spirit profile', () => {
    const r = classify({ Damage: { Value: 100, Scale: { Value: 1.2, Type: 'spirit' } } }, new Map([['Damage', tech('Impact Damage')]]));
    expect(r.modelStatus).toBe('auto');
    expect(r.damage).toHaveLength(1);
    expect(r.damage[0]).toMatchObject({
      kind: 'instant', id: 'damage', label: 'Impact Damage', damageType: 'spirit', amount: { prop: 'Damage' }, hits: { const: 1 },
      approximate: true, citation: 'spirit_power', assumptions: [], condition: null, falloff: false, canCrit: false,
      critBonusPct: null, additiveAmpsApply: true, minTier: 0,
    });
  });

  it('Flame Dash-like DPS + AbilityDuration → dot', () => {
    const r = classify(
      { DPS: { Value: 40, Scale: { Value: 0.3, Type: 'spirit' } }, AbilityDuration: { Value: 5, Scale: { Value: 1, Type: 'duration' } }, TickRate: 0.5 },
      new Map([['DPS', tech('Burn DPS')]]),
    );
    expect(r.modelStatus).toBe('auto');
    expect(r.damage[0]).toMatchObject({ kind: 'dot', dps: { prop: 'DPS' }, duration: { prop: 'AbilityDuration' }, tickInterval: { prop: 'TickRate' } });
  });

  it('DPS without a duration prop is uncovered → unmodelled with notes', () => {
    const r = classify({ DPS: 10 }, new Map([['DPS', tech('DPS')]]));
    expect(r.modelStatus).toBe('unmodelled');
    expect(r.modelNotes).toBe('Not modelled: DPS');
    expect(r.damage).toEqual([]);
  });

  it('BleedDPSPerStack-like keys are unmodelled, covered keys are still emitted', () => {
    const cards: CardMetaMap = new Map([['BleedDPSPerStack', tech('Bleed')], ['ImpactDamage', tech('Impact')]]);
    const r = classify({ BleedDPSPerStack: 5, ImpactDamage: 20 }, cards);
    expect(r.modelStatus).toBe('unmodelled');
    expect(r.modelNotes).toBe('Not modelled: BleedDPSPerStack');
    expect(r.damage.map((d) => d.id)).toEqual(['impact_damage']);
  });

  it('no qualifying props → no_damage; bullet damage gets falloff', () => {
    expect(classify({ AbilityCooldown: 30 }, new Map()).modelStatus).toBe('no_damage');
    const r = classify({ Damage: 9 }, new Map([['Damage', { label: null, cardType: 'bullet_damage', conditional: false }]]));
    expect(r.damage[0]).toMatchObject({ damageType: 'bullet', falloff: true, label: 'Damage' });
  });

  it('props that first appear in an upgrade tier get that minTier', () => {
    const cards: CardMetaMap = new Map([['ImpactDamage', tech('Proc')]]);
    const r = classify({}, cards, [{ ImpactDamage: { op: 'add', value: 40, scales: [{ type: 'spirit', coef: 0.8, multiply: false }] } }, {}, {}]);
    expect(r.damage[0]).toMatchObject({ id: 'impact_damage', minTier: 1 });
  });

  it('S24: rows of an ability charged by time cite A166; charged by events (S6) or uncharged: none', () => {
    const cards: CardMetaMap = new Map([['Damage', tech('Damage')]]);
    const ids = (raw: Record<string, unknown>, upgrades: Parameters<typeof autoClassify>[1] = []) =>
      classify(raw, cards, upgrades).damage[0]!.assumptions;
    expect(ids({ Damage: 50, AbilityCharges: 2, AbilityCooldown: 30 })).toEqual(['A166']);
    expect(ids({ Damage: 50, AbilityCooldown: 30 }, [{}, {}, { AbilityCharges: { op: 'add', value: 2, scales: [] } }])).toEqual(['A166']);
    expect(ids({ Damage: 50, AbilityCharges: 2, AbilityCooldown: 30, AbilityChargesConditionally: 1 })).toEqual([]);
    expect(ids({ Damage: 50, AbilityCharges: 2, AbilityCooldown: 0 })).toEqual([]);
    expect(ids({ Damage: 50, AbilityCooldown: 30 })).toEqual([]);
  });

  it('lowerSnake', () => {
    expect(lowerSnake('DamagePerProjectile')).toBe('damage_per_projectile');
    expect(lowerSnake('DPS')).toBe('dps');
  });
});
