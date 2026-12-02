import { ShareableBuild, ShareableCompare, SHARE_VERSION } from '@dbm/schema';
import type { AbilityState, ConditionDef } from '@dbm/schema';
import type { DatasetIndex } from '../data/dataset';
import { decodeLane, encodeLane, normaliseLane } from '../lane/settings';
import { decodeOpt, encodeOpt } from '../optimiser/settings';
import { DEFAULT_GROUND_STAY_SECONDS, DEFAULT_TARGET, emptyBuild, MAX_ITEMS } from './build';
import type { Abilities, AppState, BuildState } from './build';

/* ───────────── base64url of UTF-8 JSON ───────────── */

export function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/* ───────────── build ↔ ShareableBuild ───────────── */

const targetArray = (t: BuildState['target']) =>
  [t.maxHealth, t.currentHealthPct, t.bulletResistPct, t.spiritResistPct, t.meleeResistPct, t.critReductionPct] as [
    number, number, number, number, number, number,
  ];
const DEFAULT_TARGET_ARRAY = targetArray(DEFAULT_TARGET);

/** Returns null when no hero is selected. */
export function encodeBuild(idx: DatasetIndex, s: BuildState): ShareableBuild | null {
  const hero = s.heroKey ? idx.heroByKey.get(s.heroKey) : undefined;
  if (!hero) return null;
  const out: ShareableBuild = {
    v: SHARE_VERSION,
    h: hero.id,
    b: s.boons,
    a: s.abilities.map((x) => (x === 'locked' ? -1 : x)) as ShareableBuild['a'],
    i: s.items.flatMap((k) => {
      const it = idx.itemByKey.get(k);
      return it ? [it.id] : [];
    }),
  };
  const c: Record<string, number> = {};
  for (const [id, v] of Object.entries(s.conditions)) c[id] = typeof v === 'boolean' ? (v ? 1 : 0) : v;
  if (Object.keys(c).length) out.c = c;
  if (s.origin) out.cb = { id: s.origin.id, v: s.origin.v, s: s.origin.s };
  if (s.combat.distanceMeters !== 0) out.d = s.combat.distanceMeters;
  if (s.combat.headshotRate !== 0) out.hs = s.combat.headshotRate;
  if (s.combat.groundStaySeconds !== DEFAULT_GROUND_STAY_SECONDS) out.gs = s.combat.groundStaySeconds;
  const t = targetArray(s.target);
  if (t.some((v, i) => v !== DEFAULT_TARGET_ARRAY[i])) out.t = t;
  return out;
}

export interface DecodeResult {
  state: BuildState;
  /** Items from the link that no longer exist. */
  droppedItems: number;
}

/** Throws Error with a friendly message when the hero is gone. */
export function decodeBuild(idx: DatasetIndex, sb: ShareableBuild): DecodeResult {
  const hero = idx.heroById.get(sb.h);
  if (!hero) throw new Error('The hero in this link no longer exists.');
  const state = emptyBuild();
  state.heroKey = hero.key;
  state.boons = sb.b;
  state.abilities = sb.a.map((x): AbilityState => (x < 0 ? 'locked' : (x as 0 | 1 | 2 | 3))) as Abilities;
  let dropped = 0;
  const items: string[] = [];
  for (const id of sb.i) {
    const it = idx.itemById.get(id);
    if (!it) dropped++;
    else if (!items.includes(it.key) && items.length < MAX_ITEMS) items.push(it.key);
  }
  state.items = items;
  if (sb.cb) state.origin = { id: sb.cb.id, v: sb.cb.v, s: sb.cb.s, name: null, edited: false };
  if (sb.c) {
    const defs = collectConditionDefs(idx);
    for (const [id, v] of Object.entries(sb.c)) {
      const def = defs.get(id);
      if (!def) continue;
      state.conditions[id] = def === 'toggle' ? v !== 0 : v;
    }
  }
  if (sb.d !== undefined) state.combat.distanceMeters = sb.d;
  if (sb.hs !== undefined) state.combat.headshotRate = sb.hs;
  if (sb.gs !== undefined) state.combat.groundStaySeconds = sb.gs;
  if (sb.t) {
    const [maxHealth, currentHealthPct, bulletResistPct, spiritResistPct, meleeResistPct, critReductionPct] = sb.t;
    state.target = { maxHealth: Math.max(1, maxHealth), currentHealthPct, bulletResistPct, spiritResistPct, meleeResistPct, critReductionPct };
  }
  return { state, droppedItems: dropped };
}

function collectConditionDefs(idx: DatasetIndex): Map<string, ConditionDef['kind']> {
  const m = new Map<string, ConditionDef['kind']>();
  const { dataset } = idx;
  for (const c of dataset.globalConditions) m.set(c.id, c.kind);
  for (const a of dataset.abilities) for (const c of a.conditions) m.set(c.id, c.kind);
  for (const i of dataset.items) for (const c of i.conditions) m.set(c.id, c.kind);
  return m;
}

/* ───────────── hash ───────────── */

export function encodeHash(idx: DatasetIndex, app: AppState): string {
  if (app.mode === 'compare') {
    const l = encodeBuild(idx, app.left);
    const r = encodeBuild(idx, app.right);
    if (!l || !r) return '';
    const payload: ShareableCompare = { v: SHARE_VERSION, l, r };
    return '#c=' + toBase64Url(JSON.stringify(payload));
  }
  const b = encodeBuild(idx, app.left);
  if (!b) return '';
  // `o` (Best build settings) is optional and left out at the defaults (a link without it opens Best build at the default, Full)
  const o = encodeOpt(idx, app.opt);
  // `l` (Lane tab settings) likewise: optional, left out at the defaults
  const l = app.lane ? encodeLane(idx, normaliseLane(app.lane, app.left.heroKey)) : null;
  return '#b=' + toBase64Url(JSON.stringify({ ...b, ...(o ? { o } : {}), ...(l ? { l } : {}) }));
}

export type HashResult =
  | { kind: 'none' }
  | { kind: 'ok'; state: AppState; droppedItems: number }
  | { kind: 'error'; message: string };

const GENERIC_ERROR = 'This link could not be read, so we started a fresh build.';

export function parseHash(idx: DatasetIndex, hash: string): HashResult {
  const m = /^#?(b|c)=([A-Za-z0-9_-]*)$/.exec(hash.trim());
  if (!m) return hash.replace(/^#/, '') === '' ? { kind: 'none' } : { kind: 'error', message: GENERIC_ERROR };
  const [, kind, body] = m as unknown as [string, 'b' | 'c', string];
  let json: unknown;
  try {
    json = JSON.parse(fromBase64Url(body));
  } catch {
    return { kind: 'error', message: GENERIC_ERROR };
  }
  const version = (v: unknown) => (typeof v === 'object' && v !== null && 'v' in v ? (v as { v: unknown }).v : undefined);
  const v = version(json);
  if (typeof v === 'number' && v > SHARE_VERSION) {
    return { kind: 'error', message: 'This link was made with a newer version of the Build Maker and cannot be opened here.' };
  }
  try {
    if (kind === 'b') {
      const parsed = ShareableBuild.safeParse(json);
      if (!parsed.success) return { kind: 'error', message: GENERIC_ERROR };
      const d = decodeBuild(idx, parsed.data);
      // ShareableBuild drops unknown keys, so `o` is read from the raw JSON; a malformed `o` is ignored, not an error
      const opt = decodeOpt(idx, (json as { o?: unknown }).o);
      // `l` the same way; a hero picked twice (e.g. your own hero as an enemy) is dropped
      const decodedLane = decodeLane(idx, (json as { l?: unknown }).l);
      const lane = decodedLane ? normaliseLane(decodedLane, d.state.heroKey) : null;
      const state: AppState = { mode: 'build', left: d.state, right: emptyBuild(), ...(opt ? { opt } : {}), ...(lane ? { lane } : {}) };
      return { kind: 'ok', state, droppedItems: d.droppedItems };
    }
    const parsed = ShareableCompare.safeParse(json);
    if (!parsed.success) return { kind: 'error', message: GENERIC_ERROR };
    const l = decodeBuild(idx, parsed.data.l);
    const r = decodeBuild(idx, parsed.data.r);
    r.state.target = l.state.target;
    r.state.combat = l.state.combat;
    return { kind: 'ok', state: { mode: 'compare', left: l.state, right: r.state }, droppedItems: l.droppedItems + r.droppedItems };
  } catch (e) {
    return { kind: 'error', message: e instanceof Error ? e.message : GENERIC_ERROR };
  }
}
