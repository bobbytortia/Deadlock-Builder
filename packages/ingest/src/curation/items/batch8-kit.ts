/** Small builders shared by the batch 8 item curations (keeps each item file to the facts about that item). */
import type { AssumptionId, CitationId, ConditionDef, DamageProfile, DamageScope, Modifier, StatKey, ValueRef } from '@dbm/schema';
import type { Curation } from '../types.ts';

export const wikiSource = (page: string, revid: number): Curation['source'] => ({
  page,
  url: `https://deadlock.wiki/${page}`,
  revid,
});

export const prop = (key: string): ValueRef => ({ prop: key });
export const num = (n: number): ValueRef => ({ const: n });

interface ModOpts {
  target?: Modifier['target'];
  scope?: DamageScope;
  condition?: string | null;
  citation?: CitationId;
  assumptions?: AssumptionId[];
  appliesTo?: Modifier['appliesTo'];
  requires?: Modifier['requires'];
  extraCast?: boolean;
}

/** A modifier. `approximate` follows the brief: true whenever an assumption is listed. */
export function mod(id: string, stat: StatKey, value: ValueRef, o: ModOpts = {}): Modifier {
  const assumptions = o.assumptions ?? [];
  const m: Modifier = {
    id,
    stat,
    target: o.target ?? 'self',
    value,
    scope: o.scope ?? 'all',
    condition: o.condition ?? null,
    minTier: 0,
    citation: o.citation ?? 'items',
    assumptions,
    approximate: assumptions.length > 0,
  };
  if (o.appliesTo !== undefined) m.appliesTo = o.appliesTo;
  if (o.requires !== undefined) m.requires = o.requires;
  if (o.extraCast !== undefined) m.extraCast = o.extraCast;
  return m;
}

export const toggle = (id: string, label: string, def: boolean): ConditionDef => ({ kind: 'toggle', id, label, default: def });
/** `noUltimate`: the slot may be 1-3 only (a value of 4 falls back to the default). */
export const slotCond = (id: string, label: string, def: 1 | 2 | 3 | 4 = 1, noUltimate = false): ConditionDef => ({
  kind: 'ability_slot',
  id,
  label,
  default: def,
  ...(noUltimate ? { allowUltimate: false as const } : {}),
});

/** A spirit-damage `on_hit_proc` fired by ability damage, once per combo (no threshold, no rate). */
export function spiritProc(
  id: string,
  label: string,
  amount: ValueRef,
  condition: string | null,
  assumptions: AssumptionId[],
  extra: Partial<Extract<DamageProfile, { kind: 'on_hit_proc' }>> = {},
): DamageProfile {
  return {
    id,
    kind: 'on_hit_proc',
    label,
    trigger: 'ability_damage',
    damageType: 'spirit',
    amount,
    procChancePct: null,
    cooldown: null,
    extraTargets: null,
    falloff: false,
    canCrit: false,
    critBonusPct: null,
    additiveAmpsApply: true,
    condition,
    minTier: 0,
    citation: 'items',
    assumptions,
    approximate: assumptions.length > 0,
    ...extra,
  };
}
