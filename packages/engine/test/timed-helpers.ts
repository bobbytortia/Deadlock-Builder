/**
 * Synthetic Haze (the schema fixture: 5.26 per bullet, 9.5238 rounds/s, clip 25, reload 2.35 s) for the M57 / M58 cases. Slot 1
 * (Sleep Dagger) is rebuilt per case; slot 2 (Smoke Bomb) can carry a channel. No falloff at 0 m, no resist.
 */
import type { BuildInputDraft, ConditionDef, Dataset, DamageProfile, Item, Modifier } from '@dbm/schema';
import { makeFixture } from '../../schema/src/__tests__/fixture.ts';
import { computeBuild } from '../src/index.ts';
import { build } from './helpers.ts';

export const COND = 'ability.ability_sleep_dagger.window';
export const KEY = 'ability_sleep_dagger';
export const P = (key: string, base: number, scales: Array<{ type: 'duration' | 'spirit' | 'cooldown'; coef: number }> = []) => ({
  key, unit: 'flat' as const, label: null, cardType: null, conditional: false, value: { base, scales: scales.map((s) => ({ ...s, multiply: false })) },
});
export const common = {
  condition: null, minTier: 0, citation: null, assumptions: [], approximate: false,
  falloff: false, canCrit: false, critBonusPct: null, additiveAmpsApply: true,
};
export const mod = (id: string, stat: Modifier['stat'], value: number | { prop: string }, o: Partial<Modifier> = {}): Modifier => ({
  id, stat, target: 'self', value: typeof value === 'number' ? { const: value } : value, scope: 'all', condition: COND, minTier: 0,
  citation: null, assumptions: [], approximate: false, ...o,
} as Modifier);
export const proc = (o: Record<string, unknown> = {}): DamageProfile => ({
  ...common, id: 'proc', kind: 'on_hit_proc', label: 'Proc', damageType: 'spirit', trigger: 'bullet', amount: { const: 10 }, procChancePct: { const: 100 },
  cooldown: null, extraTargets: null, ...o,
}) as DamageProfile;
export const instant = (id: string, amount: number, o: Record<string, unknown> = {}): DamageProfile => ({
  ...common, id, kind: 'instant', label: id, damageType: 'spirit', amount: { const: amount }, hits: { const: 1 }, ...o,
}) as DamageProfile;

export interface TimedOpts {
  /** AbilityCooldown of slot 1 (omit: no cooldown prop). */
  cooldown?: number;
  /** The window prop `Lasts` (seconds); a duration scale makes it read ability_duration_pct. */
  lasts?: number;
  lastsDurationScale?: boolean;
  /** `stacks` instead of a toggle (default stacks given). */
  stacks?: { max: number; default: number };
  default?: boolean;
  charges?: { count: number; gap: number };
  modifiers?: Modifier[];
  damage?: DamageProfile[];
  extraProps?: Record<string, ReturnType<typeof P>>;
  upgrades?: Dataset['abilities'][number]['upgrades'];
}

/** Haze whose Sleep Dagger carries a timed condition `COND` (lasts = prop `Lasts`) gating `modifiers` and `damage`. */
export function timedHaze(o: TimedOpts = {}, ds: Dataset = makeFixture()): Dataset {
  const a = ds.abilities[0]!;
  a.props = {
    ...(o.cooldown !== undefined ? { AbilityCooldown: P('AbilityCooldown', o.cooldown) } : {}),
    ...(o.lasts !== undefined ? { Lasts: P('Lasts', o.lasts, o.lastsDurationScale ? [{ type: 'duration', coef: 1 }] : []) } : {}),
    ...(o.charges ? { AbilityCharges: P('AbilityCharges', o.charges.count), AbilityCooldownBetweenCharge: P('AbilityCooldownBetweenCharge', o.charges.gap) } : {}),
    ...(o.extraProps ?? {}),
  };
  if (o.upgrades) a.upgrades = o.upgrades;
  a.conditions = o.lasts === undefined ? [] : [
    (o.stacks
      ? { kind: 'stacks', id: COND, label: 'Timed stacks', max: { const: o.stacks.max }, default: o.stacks.default, lasts: { prop: 'Lasts' } }
      : { kind: 'toggle', id: COND, label: 'Buff for the window after a cast', default: o.default ?? true, lasts: { prop: 'Lasts' } }) as ConditionDef,
  ];
  a.modifiers = o.modifiers ?? [];
  a.damage = o.damage ?? [];
  return ds;
}

export const dagger = [0, 'locked', 'locked', 'locked'] as BuildInputDraft['abilities'];
export const run = (ds: Dataset, o: Partial<BuildInputDraft> = {}) => computeBuild(ds, build('hero_haze', { abilities: dagger, ...o }));

export function addItem(ds: Dataset, key: string, o: Partial<Item>): Dataset {
  ds.items.push({
    id: 2000000000 + ds.items.length, key, name: key, slot: 'spirit', tier: 1, cost: 500, activation: 'passive', components: [],
    isImbue: false, image: null, description: null, sections: [], props: {}, modifiers: [], damage: [], conditions: [],
    modelStatus: 'curated', modelNotes: null, ...o,
  } as Item);
  return ds;
}

/** The fixture weapon's hits per second (9.5238), and one magazine (25 rounds) in seconds. */
export const HPS = computeBuild(makeFixture(), build('hero_haze', { abilities: ['locked', 'locked', 'locked', 'locked'] })).sources.find((s) => s.id === 'weapon')!.perSecond! / 5.26;
export const MAG = 25 / HPS;
/** M38 firing seconds in [0, t), by hand: magazines of MAG s with 2.35 s reloads between. */
export const fireSec = (t: number): number => {
  let fire = 0;
  let at = 0;
  for (;;) {
    if (at >= t) return fire;
    fire += Math.min(MAG, t - at);
    at += MAG + 2.35;
  }
};
