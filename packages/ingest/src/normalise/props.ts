/** Raw property objects → `Prop` / `UpgradeDelta` (spec §5.2, §5.3). Shared by abilities and items. */
import { ScaleType, type Prop, type PropMap, type Scale, type UpgradeDelta } from '@dbm/schema';
import { fail, type ReportSink } from '../errors.ts';
import { inferUnit } from './units.ts';

/** Raw fields that are never props. */
export const SKIP_KEYS = new Set([
  'Key', 'Name', 'Id', 'Upgrades', 'BehaviourBits', 'IsDisabled', 'Description', 'PropertyUpgrades',
  'CorruptedUpgrades', 'Components', 'TargetTypes', 'ShopFilters', 'Cost', 'Tier', 'Slot', 'Activation',
  'StreetBrawl', 'IsImbue',
]);

/** Props whose base value is a "not set" sentinel. Keyed by prop key only (no global rule). */
export const SENTINELS: Record<string, number> = {
  AbilityCooldownBetweenCharge: -1,
  ChannelMoveSpeed: -1,
  AbilityChannelTime: 9999,
};

/** What the cards say about a prop key. */
export interface CardMeta {
  label: string | null;
  cardType: string | null;
  conditional: boolean;
}
export type CardMetaMap = Map<string, CardMeta>;

const NUM_WITH_SUFFIX = /^(-?\d+(?:\.\d+)?)\s*(m\/s|m|s|%)?$/;

export interface ParsedString {
  value: number;
  suffix: string | null;
}

/** `"8m"` → {8, 'm'}. Returns null when the string is not numeric-with-known-suffix. */
export function parseNumericString(s: string): ParsedString | null {
  const m = NUM_WITH_SUFFIX.exec(s.trim());
  if (!m) return null;
  return { value: Number(m[1]), suffix: m[2] ?? null };
}

export function parseScales(owner: string, key: string, raw: unknown): Scale[] {
  if (raw === undefined || raw === null) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  return list.map((entry) => {
    if (typeof entry !== 'object' || entry === null) return fail(`${owner}.${key}: Scale entry is not an object`);
    const e = entry as Record<string, unknown>;
    const type = ScaleType.safeParse(e.Type);
    if (!type.success) return fail(`${owner}.${key}: unknown Scale.Type ${JSON.stringify(e.Type)} (new scale type after a patch?)`);
    if (typeof e.Value !== 'number') return fail(`${owner}.${key}: Scale.Value is not a number`);
    return { type: type.data, coef: e.Value, multiply: e.Multiply === true };
  });
}

type Parsed = { base: number; scales: Scale[]; suffix: string | null; multiply: boolean };

/** Returns null when the value is not a prop (boolean, array, modifier object, null). */
export function parseValue(owner: string, key: string, v: unknown, report?: ReportSink): Parsed | null {
  if (typeof v === 'number') return { base: v, scales: [], suffix: null, multiply: false };
  if (typeof v === 'string') {
    if (v.trim() === '') {
      report?.skippedEmptyStrings.push({ owner, key });
      return null;
    }
    const p = parseNumericString(v);
    if (!p) return fail(`${owner}.${key}: string ${JSON.stringify(v)} is not numeric with a known unit suffix`);
    return { base: p.value, scales: [], suffix: p.suffix, multiply: false };
  }
  if (v === null || typeof v === 'boolean' || Array.isArray(v)) return null;
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if ('Class' in o || 'Subclass' in o) return null;
    if (o.Value === null) {
      // `{Value: null, Scale: ...}`: no base value to record. Skipped (not invented as 0) and reported.
      report?.nullValueProps.push({ owner, key });
      return null;
    }
    if (!('Value' in o)) return fail(`${owner}.${key}: object without Value or Class (unknown shape)`);
    let base: number;
    let suffix: string | null = null;
    if (typeof o.Value === 'number') base = o.Value;
    else if (typeof o.Value === 'string') {
      const p = parseNumericString(o.Value);
      if (!p) return fail(`${owner}.${key}: Value ${JSON.stringify(o.Value)} is not numeric`);
      base = p.value;
      suffix = p.suffix;
    } else return fail(`${owner}.${key}: Value is not numeric`);
    const scales = parseScales(owner, key, o.Scale);
    // A6 (ruling S8): only an entry-level `Multiply` makes the value multiply. `Multiply` on a Scale alone stays on that scale
    // (`multiply: true`) and the delta adds (the engine scales the existing coefficient of that type). Both present (Baba Hexing
    // Brew T3): the entry-level reading, as before.
    return { base, scales, suffix, multiply: o.Multiply === true };
  }
  return null;
}

/** Normalise the props of one owner (ability or item) at tier 0. */
export function normaliseProps(
  owner: string,
  raw: Record<string, unknown>,
  cards: CardMetaMap,
  report: ReportSink,
): PropMap {
  const out: PropMap = {};
  for (const [key, v] of Object.entries(raw)) {
    if (SKIP_KEYS.has(key)) continue;
    const p = parseValue(owner, key, v, report);
    if (!p) continue;
    if (key in SENTINELS && p.base === SENTINELS[key] && p.scales.length === 0) {
      report.sentinelsDropped.push({ owner, key, value: p.base });
      continue;
    }
    const meta = cards.get(key);
    const cardType = meta?.cardType ?? null;
    const unit = inferUnit({ key, suffix: p.suffix, scaleTypes: p.scales.map((s) => s.type), cardType });
    if (unit === 'unknown') report.unknownUnits.push({ owner, key });
    const prop: Prop = {
      key,
      value: { base: p.base, scales: p.scales },
      unit,
      label: meta?.label ?? null,
      cardType,
      conditional: meta?.conditional ?? false,
    };
    out[key] = prop;
  }
  return out;
}

/** One raw upgrade field → delta. Returns null for non-delta fields (`DescKey`). */
export function parseDelta(owner: string, key: string, v: unknown): UpgradeDelta | null {
  if (key === 'DescKey') return null;
  const p = parseValue(owner, key, v);
  if (!p) return fail(`${owner}: upgrade field ${key} has unsupported value ${JSON.stringify(v)}`);
  return { op: p.multiply ? 'multiply' : 'add', value: p.base, scales: p.scales };
}
