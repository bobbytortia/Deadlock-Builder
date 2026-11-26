/** Cross-check against api.deadlock-api.com (spec §8). */
import type { Ability, Hero, Item, Prop } from '@dbm/schema';
import { HttpError, type HttpClient } from './http.ts';
import { parseNumericString } from './normalise/props.ts';

const API = 'https://api.deadlock-api.com/v1/assets';
const DAY = 24 * 3600 * 1000;
const UNIT_FACTOR = 0.0254;

export interface Mismatch {
  owner: string;
  field: string;
  wiki: number;
  api: number;
  damageRelevant: boolean;
}

export interface CrosscheckReport {
  ran: boolean;
  apiClientVersion: number | null;
  compared: { heroes: number; weapons: number; items: number; abilities: number; values: number };
  unitConversions: number;
  damageMismatches: Mismatch[];
  otherMismatches: Mismatch[];
  notes: string[];
}

type Json = Record<string, unknown>;

export const tolerance = (wiki: number) => Math.max(0.01, 0.002 * Math.abs(wiki));
export const close = (a: number, b: number) => Math.abs(a - b) <= tolerance(a);
/** Wiki metres vs API game units. */
export const isUnitConversion = (wiki: number, api: number) => Math.abs(wiki - api * UNIT_FACTOR) <= 0.01 * Math.abs(wiki);

export function apiNumber(v: unknown): number | null {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return parseNumericString(v)?.value ?? null;
  return null;
}

const DAMAGE_CARD_TYPES = new Set(['tech_damage', 'bullet_damage', 'melee_damage']);

export interface CrosscheckInput {
  heroes: Hero[];
  abilities: Ability[];
  items: Item[];
  apiHeroes: Json[];
  apiItems: Json[];
}

export function compare(input: CrosscheckInput): Omit<CrosscheckReport, 'ran' | 'apiClientVersion'> {
  const damage: Mismatch[] = [];
  const other: Mismatch[] = [];
  const notes: string[] = [];
  let unitConversions = 0;
  let values = 0;
  const counts = { heroes: 0, weapons: 0, items: 0, abilities: 0, values: 0 };

  const check = (owner: string, field: string, wiki: number, api: number | null, damageRelevant: boolean) => {
    if (api === null) return;
    values++;
    if (close(wiki, api)) return;
    if (isUnitConversion(wiki, api)) {
      unitConversions++;
      return;
    }
    (damageRelevant ? damage : other).push({ owner, field, wiki, api, damageRelevant });
  };

  const apiItemsByClass = new Map<string, Json>();
  for (const it of input.apiItems) apiItemsByClass.set(String(it.class_name), it);
  const apiHeroesById = new Map<number, Json>();
  for (const h of input.apiHeroes) apiHeroesById.set(Number(h.id), h);

  for (const hero of input.heroes) {
    const ah = apiHeroesById.get(hero.id);
    if (!ah) {
      notes.push(`hero ${hero.key} (id ${hero.id}) not found in deadlock-api`);
      continue;
    }
    counts.heroes++;
    const levelUp = (ah.standard_level_up_upgrades ?? {}) as Record<string, number>;
    check(hero.key, 'perBoon.bulletDamage', hero.perBoon.bulletDamage, apiNumber(levelUp.MODIFIER_VALUE_BASE_BULLET_DAMAGE_FROM_LEVEL), true);
    check(hero.key, 'perBoon.spiritPower', hero.perBoon.spiritPower, apiNumber(levelUp.MODIFIER_VALUE_TECH_POWER), true);
    check(hero.key, 'perBoon.maxHealth', hero.perBoon.maxHealth, apiNumber(levelUp.MODIFIER_VALUE_BASE_HEALTH_FROM_LEVEL), false);
    const stats = (ah.starting_stats ?? {}) as Record<string, { value?: unknown }>;
    check(hero.key, 'base.maxHealth', hero.base.maxHealth, apiNumber(stats.max_health?.value), false);

    const weaponClass = ((ah.items ?? {}) as Record<string, string>).weapon_primary;
    const wi = weaponClass ? ((apiItemsByClass.get(weaponClass)?.weapon_info ?? null) as Json | null) : null;
    if (!wi) {
      notes.push(`hero ${hero.key}: no weapon_info for ${weaponClass}`);
      continue;
    }
    counts.weapons++;
    const w = hero.weapon;
    check(hero.key, 'weapon.bulletDamage', w.bulletDamage, apiNumber(wi.bullet_damage), true);
    check(hero.key, 'weapon.clipSize', w.clipSize, apiNumber(wi.clip_size), true);
    check(hero.key, 'weapon.reloadTime', w.reloadTime, apiNumber(wi.reload_duration), true);
    check(hero.key, 'weapon.bulletsPerShot', w.bulletsPerShot, apiNumber(wi.bullets), true);
  }

  const compareProps = (owner: string, props: Record<string, Prop>, ap: Json | undefined) => {
    if (!ap) return;
    for (const prop of Object.values(props)) {
      const a = ap[prop.key] as Json | undefined;
      if (!a) continue;
      const spiritScale = prop.value.scales.find((s) => s.type === 'spirit');
      const dmg = (prop.cardType !== null && DAMAGE_CARD_TYPES.has(prop.cardType)) || spiritScale !== undefined;
      check(owner, `${prop.key}.base`, prop.value.base, apiNumber(a.value), dmg);
      const sf = a.scale_function as Json | undefined;
      if (spiritScale && sf && sf.stat_scale !== undefined) {
        check(owner, `${prop.key}.spiritCoef`, spiritScale.coef, apiNumber(sf.stat_scale), true);
      }
    }
  };

  for (const item of input.items) {
    const ai = apiItemsByClass.get(item.key);
    if (!ai) {
      notes.push(`item ${item.key} not found in deadlock-api`);
      continue;
    }
    counts.items++;
    check(item.key, 'cost', item.cost, apiNumber(ai.cost), true);
    compareProps(item.key, item.props, ai.properties as Json | undefined);
  }
  for (const ab of input.abilities) {
    const ai = apiItemsByClass.get(ab.key);
    if (!ai) {
      notes.push(`ability ${ab.key} not found in deadlock-api`);
      continue;
    }
    counts.abilities++;
    compareProps(ab.key, ab.props, ai.properties as Json | undefined);
  }
  counts.values = values;
  return { compared: counts, unitConversions, damageMismatches: damage, otherMismatches: other, notes };
}

export interface ApiAssets {
  apiHeroes: Json[];
  apiItems: Json[];
  apiClientVersion: number | null;
  notes: string[];
}

export const indexApiItems = (items: Json[]): Map<string, Json> => new Map(items.map((i) => [String(i.class_name), i]));

export async function fetchApiAssets(http: HttpClient): Promise<ApiAssets> {
  const apiHeroes = await http.json<Json[]>(`${API}/heroes`, { maxAgeMs: DAY });
  const apiItems = await http.json<Json[]>(`${API}/items`, { maxAgeMs: DAY });
  const notes: string[] = [];
  let apiClientVersion: number | null = null;
  try {
    const v = await http.json<number[]>(`${API}/versions`, { maxAgeMs: DAY });
    if (Array.isArray(v) && v.length && v.every((x) => typeof x === 'number')) apiClientVersion = Math.max(...v);
  } catch (e) {
    if (e instanceof HttpError || (e as Error).name === 'OfflineCacheMissError')
      notes.push(`client version unavailable: ${(e as Error).message}`);
    else throw e;
  }
  return { apiHeroes, apiItems, apiClientVersion, notes };
}

export function runCrosscheck(assets: ApiAssets, input: Omit<CrosscheckInput, 'apiHeroes' | 'apiItems'>): CrosscheckReport {
  const r = compare({ ...input, apiHeroes: assets.apiHeroes, apiItems: assets.apiItems });
  return { ran: true, apiClientVersion: assets.apiClientVersion, ...r, notes: [...assets.notes, ...r.notes] };
}
