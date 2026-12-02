/**
 * Ability pass Stage 2, Task 2: a copy of the dataset where Infernus's abilities use every new row form, for the M40 bound
 * tests (`soundness.test.ts`, `bound-property.test.ts`). Synthetic props, chosen so each form matters:
 * - Incendiary Projectile (slot 1): M50 product `Damage` (40 + 0.6 SP) × `Hits` (3, +1 at T2); an M51 bonus of `BonusPct`
 *   (20 + 0.1 SP, +10 at T1) below 50% target health (context), and +15% from T2 (const, no condition).
 * - Flame Dash (slot 2): dot with dps = M50 product `DPS` × 1.5, an M51 bonus (`BonusPct` 25, toggle default on); and an M52
 *   instant of `HealthPct` (4 + 0.02 SP) % of max health.
 * - Fire Bomb (slot 4): M51 health scaling from `Damage` at ≥ 100% to `MaxDamage` (300 + 2 SP) at ≤ 30%; an M52 execute
 *   (100% of current health, pure, no resist or amps) at or below `ExecuteThreshold` (25%) target health.
 */
import type { Ability, ConditionDef, Dataset, DamageProfile, Prop } from '@dbm/schema';

export const FORMS_HERO = 'hero_inferno';

const prop = (key: string, base: number, spirit = 0): Prop => ({
  key, unit: 'flat', label: null, cardType: null, conditional: false,
  value: { base, scales: spirit === 0 ? [] : [{ type: 'spirit', coef: spirit, multiply: false }] },
});
const common = {
  minTier: 0, citation: null, assumptions: [] as string[], approximate: false, falloff: false, canCrit: false, critBonusPct: null,
  additiveAmpsApply: true,
};

/** Applies `f` to the ability `key` of a structured copy of `ds`. */
export function mapAbility(ds: Dataset, key: string, f: (a: Ability) => void): Dataset {
  const out = { ...ds, abilities: ds.abilities.map((a) => (a.key === key ? structuredClone(a) : a)) } as Dataset;
  f(out.abilities.find((a) => a.key === key)!);
  return out;
}

export function withAbilityForms(ds: Dataset): Dataset {
  let out = mapAbility(ds, 'ability_incendiary_projectile', (a) => {
    const low = `ability.${a.key}.low_health`;
    a.props = { ...a.props, Hits: prop('Hits', 3), BonusPct: prop('BonusPct', 20, 0.1) };
    a.upgrades[0]!.deltas.BonusPct = { op: 'add', value: 10, scales: [] };
    a.upgrades[1]!.deltas.Hits = { op: 'add', value: 1, scales: [] };
    a.conditions = [{ kind: 'context', id: low, label: 'Target at or below 50% health', source: 'targetHealthPct', op: 'lte', threshold: { const: 50 } } as ConditionDef];
    a.damage = [{
      ...common, id: 'damage', label: 'Damage', damageType: 'spirit', condition: null, kind: 'instant',
      amount: { product: [{ prop: 'Damage' }, { prop: 'Hits' }] }, hits: { const: 1 },
      multipliers: [{ pct: { prop: 'BonusPct' }, condition: low, minTier: 0 }, { pct: { const: 15 }, condition: null, minTier: 2 }],
    } as DamageProfile];
  });
  out = mapAbility(out, 'ability_flame_dash', (a) => {
    const on = `ability.${a.key}.empowered`;
    a.props = { ...a.props, BonusPct: prop('BonusPct', 25), HealthPct: prop('HealthPct', 4, 0.02) };
    a.conditions = [{ kind: 'toggle', id: on, label: 'Empowered', default: true } as ConditionDef];
    a.damage = [
      {
        ...common, id: 'dps', label: 'Damage Per Second', damageType: 'spirit', condition: null, kind: 'dot',
        dps: { product: [{ prop: 'DPS' }, { const: 1.5 }] }, duration: { prop: 'AbilityDuration' }, tickInterval: { prop: 'TickRate' },
        multipliers: [{ pct: { prop: 'BonusPct' }, condition: on, minTier: 0 }],
      } as DamageProfile,
      {
        ...common, id: 'pct_hit', label: 'Health hit', damageType: 'spirit', condition: null, kind: 'instant',
        amount: { const: 0 }, hits: { const: 1 }, amountPctOfHealth: { percent: { prop: 'HealthPct' }, of: 'max' },
      } as DamageProfile,
    ];
  });
  out = mapAbility(out, 'ability_fire_bomb', (a) => {
    const exec = `ability.${a.key}.execute`;
    a.props = { ...a.props, MaxDamage: prop('MaxDamage', 300, 2), ExecuteThreshold: prop('ExecuteThreshold', 25) };
    a.conditions = [{ kind: 'context', id: exec, label: 'Target at or below the execute threshold', source: 'targetHealthPct', op: 'lte', threshold: { prop: 'ExecuteThreshold' } } as ConditionDef];
    a.damage = [
      {
        ...common, id: 'damage', label: 'Damage', damageType: 'spirit', condition: null, kind: 'instant',
        amount: { prop: 'Damage' }, hits: { const: 1 },
        healthScaling: { maxAmount: { prop: 'MaxDamage' }, fromPct: { const: 100 }, toPct: { const: 30 } },
      } as DamageProfile,
      {
        ...common, id: 'execute', label: 'Execute', damageType: 'pure', condition: exec, kind: 'instant', ignoresResist: true,
        ignoresAmps: true, amount: { const: 0 }, hits: { const: 1 }, amountPctOfHealth: { percent: { const: 100 }, of: 'current' },
      } as DamageProfile,
    ];
  });
  return out;
}
