/**
 * The Best build tab's settings (docs/specs/build-optimiser.md §2 and §7), their defaults, the optimiser request built from
 * them, and the optional `o` field of a `#b=` link. Type-only imports from @dbm/optimiser: this module is in the main chunk
 * (share.ts uses it), the optimiser itself is not.
 */
import type { OptimiseRequest } from '@dbm/optimiser';
import type { MeasureSpec } from '@dbm/schema';
import type { DatasetIndex } from '../data/dataset';
import type { BuildState } from '../state/build';
import { FULL_COMBO, FULL_COMBO_HINT, SUSTAINED_INCL_PROCS, SUSTAINED_INCL_PROCS_HINT } from '../labels';
import { DEFAULT_MS } from './limits';

export type MeasureChoice = 'fight' | 'weapon' | 'combo';
/** Which damage the fight measure scores (MeasureSpec.damage); only used when the measure is Fight. */
export type BuildType = 'any' | 'gun' | 'spirit';

export interface OptSettings {
  souls: number;
  measure: MeasureChoice;
  /** Fight window in seconds, 3–30 (the fight measure; with `alwaysOn`, also the window a ramp is averaged over). */
  window: number;
  /** 0–4 green (vitality) items at least. */
  minGreen: number;
  /** Share of enemy damage taken as bullets, for effective health (0–1). */
  bulletShare: number;
  /** Optional effective-health floor; null is none. */
  minEhp: number | null;
  locks: string[];
  excludes: string[];
  /** Count only effects that need no condition (docs/specs/always-on-only.md). */
  alwaysOn: boolean;
  /** Fight measure only. Kept when another measure is chosen, so switching back restores it. */
  buildType: BuildType;
}

export const MIN_WINDOW = 3;
export const MAX_WINDOW = 30;
export const MAX_GREEN = 4;
export const MAX_SOULS = 100_000;
export const MAX_EHP = 100_000;

export const DEFAULT_OPT: OptSettings = {
  souls: 48_600,
  measure: 'fight',
  window: 10,
  minGreen: 3,
  bulletShare: 0.5,
  minEhp: null,
  locks: [],
  excludes: [],
  alwaysOn: false,
  buildType: 'any',
};

/**
 * Souls assumed when an `o` has no `s`. Fixed at the old default (32,000): links made before the default moved to Full
 * (48,600) wrote `s` only when it differed from 32,000, so they must still open as they were. With no `o` at all the
 * settings are DEFAULT_OPT.
 */
export const LEGACY_O_SOULS = 32_000;

const clamp = (n: number, lo: number, hi: number) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo);

/** Bring any settings into range (whole souls, whole window and green count, share 0–1, no duplicate or crossed keys). */
export function normaliseOpt(o: OptSettings): OptSettings {
  const locks = [...new Set(o.locks)];
  return {
    souls: Math.round(clamp(o.souls, 0, MAX_SOULS)),
    measure: o.measure,
    window: Math.round(clamp(o.window, MIN_WINDOW, MAX_WINDOW)),
    minGreen: Math.round(clamp(o.minGreen, 0, MAX_GREEN)),
    bulletShare: clamp(o.bulletShare, 0, 1),
    minEhp: o.minEhp === null || !Number.isFinite(o.minEhp) || o.minEhp <= 0 ? null : Math.round(clamp(o.minEhp, 1, MAX_EHP)),
    locks,
    excludes: [...new Set(o.excludes)].filter((k) => !locks.includes(k)),
    alwaysOn: o.alwaysOn === true,
    buildType: o.buildType === 'gun' || o.buildType === 'spirit' ? o.buildType : 'any',
  };
}

export function measureSpec(o: Pick<OptSettings, 'measure' | 'window'> & { buildType?: BuildType }): MeasureSpec {
  if (o.measure !== 'fight') return { kind: o.measure };
  return o.buildType === 'gun' || o.buildType === 'spirit'
    ? { kind: 'fight', windowSeconds: o.window, damage: o.buildType }
    : { kind: 'fight', windowSeconds: o.window };
}

/** "Fight damage (10 s)", "Sustained DPS incl. procs", "Full combo damage": each the name of the Build-tab card it matches. */
export function measureLabel(spec: MeasureSpec): string {
  if (spec.kind === 'fight') {
    const what = spec.damage === 'gun' ? 'Gun' : spec.damage === 'spirit' ? 'Spirit' : 'Fight';
    return `${what} damage (${spec.windowSeconds ?? 10} s)`;
  }
  return spec.kind === 'weapon' ? SUSTAINED_INCL_PROCS : FULL_COMBO;
}

/** The measure's hint line, as the matching Build-tab card shows it (none for the fight). */
export function measureHint(spec: MeasureSpec): string | undefined {
  if (spec.kind === 'fight') return undefined;
  return spec.kind === 'weapon' ? SUSTAINED_INCL_PROCS_HINT : FULL_COMBO_HINT;
}

/** Short form for the item cards: "+18% sustained DPS incl. procs". */
export function measureNoun(spec: MeasureSpec): string {
  if (spec.kind === 'fight') return `fight damage (${spec.windowSeconds ?? 10} s)`;
  return spec.kind === 'weapon' ? 'sustained DPS incl. procs' : 'full combo damage';
}

/** Decimals the measure is shown with: DPS to one place, damage totals whole. */
export const measureDecimals = (spec: MeasureSpec): number => (spec.kind === 'weapon' ? 1 : 0);

export type RunSettings = Pick<BuildState, 'conditions' | 'combat' | 'target'>;

/** The request for these settings: target, distance, headshots and conditions come from the Build tab (spec §2). */
export function toRequest(heroKey: string, opt: OptSettings, from: RunSettings): OptimiseRequest {
  const o = normaliseOpt(opt);
  return {
    heroKey,
    souls: o.souls,
    measure: measureSpec(o),
    minGreen: o.minGreen,
    locks: o.locks,
    excludes: o.excludes,
    settings: { conditions: from.conditions, combat: from.combat, target: from.target },
    bulletShare: o.bulletShare,
    ...(o.minEhp !== null ? { minEhp: o.minEhp } : {}),
    ...(o.alwaysOn ? { alwaysOnOnly: true, rampWindowSeconds: o.window } : {}),
    timeLimitMs: DEFAULT_MS,
  };
}

/* ───────────── `o` in the share link ───────────── */

/**
 * Compact form: souls, measure (w/c/f), window, green minimum, bullet share in percent, EHP floor, locked and excluded
 * item ids, and `a: 1` for always-on only. Fields equal to the default are left out; settings equal to the default give no
 * `o` at all. Once any field is written, `s` is written too (even at 48,600), because an `o` without `s` means LEGACY_O_SOULS.
 */
export interface ShareOpt {
  a?: 1;
  s?: number;
  m?: 'w' | 'c' | 'f';
  t?: number;
  g?: number;
  w?: number;
  e?: number;
  l?: number[];
  x?: number[];
  /** Build type (fight measure only): 'g' gun or 's' spirit; absent is any. */
  b?: 'g' | 's';
}

const M_CODE = { weapon: 'w', combo: 'c', fight: 'f' } as const;
const M_FROM = { w: 'weapon', c: 'combo', f: 'fight' } as const;

export function encodeOpt(idx: DatasetIndex, opt: OptSettings | undefined): ShareOpt | undefined {
  if (!opt) return undefined;
  const o = normaliseOpt(opt);
  const d = DEFAULT_OPT;
  const ids = (keys: string[]) => keys.flatMap((k) => {
    const it = idx.itemByKey.get(k);
    return it ? [it.id] : [];
  });
  const out: ShareOpt = {};
  if (o.measure !== d.measure) out.m = M_CODE[o.measure];
  if (o.window !== d.window) out.t = o.window;
  if (o.minGreen !== d.minGreen) out.g = o.minGreen;
  if (o.bulletShare !== d.bulletShare) out.w = Math.round(o.bulletShare * 100);
  if (o.minEhp !== null) out.e = o.minEhp;
  const l = ids(o.locks);
  const x = ids(o.excludes);
  if (l.length) out.l = l;
  if (x.length) out.x = x;
  if (o.alwaysOn) out.a = 1;
  if (o.measure === 'fight' && o.buildType !== 'any') out.b = o.buildType === 'gun' ? 'g' : 's';
  if (Object.keys(out).length === 0 && o.souls === d.souls) return undefined;
  return { s: o.souls, ...out };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number, int = true): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi && (!int || Number.isInteger(v)) ? v : undefined;
const BAD = Symbol('bad');

/**
 * Reads `o` from an untrusted link. Returns null when it is absent or malformed (the build itself still opens: the
 * optimiser settings fall back to the defaults). Items that no longer exist are dropped.
 */
export function decodeOpt(idx: DatasetIndex, raw: unknown): OptSettings | null {
  if (raw === undefined || !isObj(raw)) return null;
  const pick = <T,>(key: string, read: (v: unknown) => T | undefined, fallback: T): T | typeof BAD => {
    if (!(key in raw)) return fallback;
    const v = read(raw[key]);
    return v === undefined ? BAD : v;
  };
  const items = (v: unknown): string[] | undefined => {
    if (!Array.isArray(v) || v.length > 200 || !v.every((x) => num(x, 1, Number.MAX_SAFE_INTEGER) !== undefined)) return undefined;
    return (v as number[]).flatMap((id) => {
      const it = idx.itemById.get(id);
      return it ? [it.key] : [];
    });
  };
  const d = DEFAULT_OPT;
  const souls = pick('s', (v) => num(v, 0, MAX_SOULS), LEGACY_O_SOULS);
  const m = pick('m', (v) => (v === 'w' || v === 'c' || v === 'f' ? M_FROM[v] : undefined), d.measure);
  const window = pick('t', (v) => num(v, MIN_WINDOW, MAX_WINDOW), d.window);
  const minGreen = pick('g', (v) => num(v, 0, MAX_GREEN), d.minGreen);
  const w = pick('w', (v) => num(v, 0, 100), Math.round(d.bulletShare * 100));
  const e = pick<number | null>('e', (v) => num(v, 1, MAX_EHP), null);
  const locks = pick('l', items, []);
  const excludes = pick('x', items, []);
  const alwaysOn = pick('a', (v) => (v === 1 ? true : undefined), false);
  const b = pick('b', (v) => (v === 'g' ? 'gun' : v === 's' ? 'spirit' : undefined), 'any' as BuildType);
  const all = [b, souls, m, window, minGreen, w, e, locks, excludes, alwaysOn];
  if (all.some((v) => v === BAD)) return null;
  return normaliseOpt({
    souls: souls as number,
    measure: m as MeasureChoice,
    window: window as number,
    minGreen: minGreen as number,
    bulletShare: (w as number) / 100,
    minEhp: e as number | null,
    locks: locks as string[],
    excludes: excludes as string[],
    alwaysOn: alwaysOn as boolean,
    buildType: b as BuildType,
  });
}
