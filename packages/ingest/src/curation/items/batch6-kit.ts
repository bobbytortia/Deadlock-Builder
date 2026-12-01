/**
 * Small constructors shared by the batch-6 item curations. They only fill the boilerplate fields of a Modifier or
 * ConditionDef; every number is still a `{ prop }` reference to the item's own data, or a cited `{ const }`.
 */
import type { AssumptionId, CitationId, ConditionDef, DamageProfile, Modifier, StatKey, ValueRef } from '@dbm/schema';

export const prop = (key: string): ValueRef => ({ prop: key });
export const num = (n: number): ValueRef => ({ const: n });

/** `source` of a Curation: the wiki page, its URL and the revid in data/item-pages.json. */
export const source = (page: string, revid: number) => ({ page, url: `https://deadlock.wiki/${page}`, revid });

interface ModArgs {
  id: string;
  stat: StatKey;
  value: ValueRef;
  scope: Modifier['scope'];
  condition: string | null;
  citation: CitationId;
  target?: 'self' | 'enemy';
  assumptions?: AssumptionId[];
  requires?: Modifier['requires'];
  magazineLimited?: boolean;
}

/** A modifier. Listing an assumption always sets `approximate` (docs/assumptions.md). */
export function modifier(a: ModArgs): Modifier {
  const assumptions = a.assumptions ?? [];
  return {
    id: a.id,
    stat: a.stat,
    target: a.target ?? 'self',
    value: a.value,
    scope: a.scope,
    condition: a.condition,
    minTier: 0,
    citation: a.citation,
    assumptions,
    approximate: assumptions.length > 0,
    ...(a.requires ? { requires: a.requires } : {}),
    ...(a.magazineLimited ? { magazineLimited: true } : {}),
  };
}

/** `item.<item_key>.<name>` */
export const cid = (itemKey: string, name: string): string => `item.${itemKey}.${name}`;

export const toggle = (itemKey: string, name: string, label: string, dflt: boolean): ConditionDef => ({
  kind: 'toggle',
  id: cid(itemKey, name),
  label,
  default: dflt,
});

export const stacks = (
  itemKey: string,
  name: string,
  label: string,
  max: ValueRef,
  dflt: number,
  ramp?: Extract<ConditionDef, { kind: 'stacks' }>['ramp'],
): ConditionDef => ({
  kind: 'stacks',
  id: cid(itemKey, name),
  label,
  max,
  default: dflt,
  ...(ramp ? { ramp } : {}),
});

export const context = (
  itemKey: string,
  name: string,
  label: string,
  source: 'distance' | 'targetHealthPct',
  op: 'lt' | 'lte' | 'gt' | 'gte',
  threshold: ValueRef,
): ConditionDef => ({ kind: 'context', id: cid(itemKey, name), label, source, op, threshold });

/** The global "your own health is above the item thresholds" toggle (PA5). */
export const SELF_HEALTH_HIGH = 'global.self_health_high';

/** A headshot bonus proc (Headshot Booster, Headhunter). A60: flat, falls off, cannot crit. */
export function headshotProc(c: { id: string; label: string; citation: CitationId; assumptions: AssumptionId[] }): DamageProfile {
  return {
    id: c.id,
    kind: 'on_hit_proc',
    label: c.label,
    damageType: 'bullet',
    trigger: 'headshot',
    amount: prop('HeadShotBonusDamage'),
    procChancePct: prop('ProcChance'),
    cooldown: prop('AbilityCooldown'),
    extraTargets: null,
    falloff: true,
    canCrit: false,
    critBonusPct: null,
    additiveAmpsApply: false,
    condition: null,
    minTier: 0,
    citation: c.citation,
    assumptions: c.assumptions,
    approximate: c.assumptions.length > 0,
  };
}

