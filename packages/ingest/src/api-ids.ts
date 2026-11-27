/** Ability numeric ids from the community API's `/v1/assets/items` list (matched on class_name). */
import type { Dataset } from '@dbm/schema';
import { fail } from './errors.ts';

type Json = Record<string, unknown>;

export function applyApiAbilityIds(d: Pick<Dataset, 'abilities'>, apiItems: Json[]): { missing: string[] } {
  const byClass = new Map<string, number>();
  for (const it of apiItems) {
    if (typeof it.class_name === 'string' && typeof it.id === 'number' && Number.isInteger(it.id)) {
      byClass.set(it.class_name, it.id);
    }
  }
  const missing: string[] = [];
  for (const a of d.abilities) {
    const id = byClass.get(a.key);
    if (id === undefined) missing.push(a.key);
    else a.id = id;
  }
  if (missing.length > 0) {
    fail(`deadlock-api has no id for ${missing.length} abilities: ${missing.join(', ')}`);
  }
  return { missing };
}

/** Without API assets: reuse ids from the previously ingested dataset (matched by ability key). */
export function carryOverAbilityIds(d: Pick<Dataset, 'abilities'>, old: unknown): void {
  const prev = new Map<string, number>();
  const list = (old as { abilities?: unknown } | null)?.abilities;
  if (Array.isArray(list)) {
    for (const a of list as Json[]) {
      if (typeof a.key === 'string' && typeof a.id === 'number') prev.set(a.key, a.id);
    }
  }
  for (const a of d.abilities) {
    const id = prev.get(a.key);
    if (id !== undefined) a.id = id;
  }
}

/** Never write null ids: fail naming the abilities still without one. */
export function assertAbilityIds(d: Pick<Dataset, 'abilities'>): void {
  const missing = d.abilities.filter((a) => a.id === null).map((a) => a.key);
  if (missing.length > 0) {
    fail(
      `${missing.length} abilities have no id (API assets unavailable and none in the previous dataset.json): ${missing.join(', ')}`,
    );
  }
}
