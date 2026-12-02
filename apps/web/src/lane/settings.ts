/**
 * Lane tab settings (docs/specs/lane-mode.md §7), their share-link form (`l` in a `#b=` link) and the optimiser request.
 * Type-only imports from @dbm/optimiser: this module is in the main chunk (share.ts uses it).
 */
import type { LaneRequest } from '@dbm/optimiser';
import type { CommunityBuild } from '@dbm/schema';
import type { DatasetIndex } from '../data/dataset';
import { DEFAULT_TARGET, type BuildState } from '../state/build';
import { DEFAULT_OPT, toRequest, type RunSettings } from '../optimiser/settings';

export { mostPlayedBuild } from './loadoutBuilds';

export interface LaneSettings {
  partner: string | null;
  enemies: [string | null, string | null];
  souls: number;
  /** Trade window in seconds. */
  window: number;
}

export const MIN_SOULS = 800;
export const MAX_SOULS = 9000;
export const MIN_WINDOW = 3;
export const MAX_WINDOW = 30;

export const DEFAULT_LANE: LaneSettings = { partner: null, enemies: [null, null], souls: 3000, window: 10 };

const clamp = (n: number, lo: number, hi: number, fallback: number) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback);

/** Clamp the numbers; a hero is unique in a match, so drop picks equal to your hero, enemy 2 equal to enemy 1, and a partner who is an enemy. A lone enemy 2 moves to slot 1. */
export function normaliseLane(l: LaneSettings, heroKey: string | null): LaneSettings {
  const ok = (k: string | null): k is string => k !== null && k !== heroKey;
  let e1 = ok(l.enemies[0]) ? l.enemies[0] : null;
  let e2 = ok(l.enemies[1]) && l.enemies[1] !== e1 ? l.enemies[1] : null;
  if (e1 === null && e2 !== null) [e1, e2] = [e2, null];
  const partner = ok(l.partner) && l.partner !== e1 && l.partner !== e2 ? l.partner : null;
  return {
    partner,
    enemies: [e1, e2],
    souls: Math.round(clamp(l.souls, MIN_SOULS, MAX_SOULS, DEFAULT_LANE.souls)),
    window: Math.round(clamp(l.window, MIN_WINDOW, MAX_WINDOW, DEFAULT_LANE.window)),
  };
}

/* ───────────── `l` in the share link ───────────── */

/** Hero ids: partner `p`, enemies `e` (one or two). `s` souls and `t` window only when not the default. */
export interface ShareLane {
  p?: number;
  e?: number[];
  s?: number;
  t?: number;
}

export function encodeLane(idx: DatasetIndex, lane: LaneSettings): ShareLane | null {
  const l = normaliseLane(lane, null);
  const id = (k: string | null) => (k === null ? undefined : idx.heroByKey.get(k)?.id);
  const out: ShareLane = {};
  const p = id(l.partner);
  if (p !== undefined) out.p = p;
  const e = l.enemies.flatMap((k) => {
    const v = id(k);
    return v === undefined ? [] : [v];
  });
  if (e.length) out.e = e;
  if (l.souls !== DEFAULT_LANE.souls) out.s = l.souls;
  if (l.window !== DEFAULT_LANE.window) out.t = l.window;
  return Object.keys(out).length ? out : null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : undefined;

/** Reads `l` from an untrusted link. Malformed gives null (the build still opens); a hero that no longer exists gives an empty slot. */
export function decodeLane(idx: DatasetIndex, raw: unknown): LaneSettings | null {
  if (!isObj(raw)) return null;
  const key = (v: unknown): string | null | undefined => {
    const n = num(v, 1, Number.MAX_SAFE_INTEGER);
    return n === undefined ? undefined : (idx.heroById.get(n)?.key ?? null);
  };
  let partner: string | null = null;
  if ('p' in raw) {
    const k = key(raw.p);
    if (k === undefined) return null;
    partner = k;
  }
  const enemies: [string | null, string | null] = [null, null];
  if ('e' in raw) {
    if (!Array.isArray(raw.e) || raw.e.length > 2) return null;
    for (let i = 0; i < raw.e.length; i++) {
      const k = key(raw.e[i]);
      if (k === undefined) return null;
      enemies[i] = k;
    }
  }
  let souls = DEFAULT_LANE.souls;
  if ('s' in raw) {
    const s = num(raw.s, MIN_SOULS, MAX_SOULS);
    if (s === undefined) return null;
    souls = s;
  }
  let window = DEFAULT_LANE.window;
  if ('t' in raw) {
    const t = num(raw.t, MIN_WINDOW, MAX_WINDOW);
    if (t === undefined) return null;
    window = t;
  }
  return normaliseLane({ partner, enemies, souls, window }, null);
}

/**
 * The request for these settings. Distance, headshots and conditions come from the Build tab through the Best build
 * derivation (`toRequest`), not a second copy of it. The Build tab's target does not: every lane victim is a hero at 100%
 * current health (controller ruling R14, A132), so the target sent is the default and editing My build's target never
 * re-runs the lane. Null until your hero and one enemy are chosen.
 */
export function toLaneRequest(
  lane: LaneSettings,
  hero: BuildState,
  builds: Record<string, CommunityBuild | null>,
): LaneRequest | null {
  if (!hero.heroKey) return null;
  const l = normaliseLane(lane, hero.heroKey);
  const [e1, e2] = l.enemies;
  if (e1 === null) return null;
  const run: RunSettings = { conditions: hero.conditions, combat: hero.combat, target: { ...DEFAULT_TARGET } };
  return {
    heroKey: hero.heroKey,
    partnerKey: l.partner,
    enemyKeys: e2 === null ? [e1] : [e1, e2],
    souls: l.souls,
    windowSeconds: l.window,
    settings: toRequest(hero.heroKey, DEFAULT_OPT, run).settings,
    builds,
  };
}
