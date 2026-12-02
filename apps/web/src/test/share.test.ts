import { describe, expect, it } from 'vitest';
import { emptyBuild, DEFAULT_TARGET } from '../state/build';
import type { AppState, BuildState } from '../state/build';
import { decodeBuild, encodeBuild, encodeHash, fromBase64Url, parseHash, toBase64Url } from '../state/share';
import { fixtureIndex } from './utils';

const idx = fixtureIndex();
const sample = (): BuildState => ({
  ...emptyBuild(),
  heroKey: 'hero_haze',
  boons: 12,
  abilities: [2, 'locked', 0, 'locked'],
  items: ['upgrade_chain_lightning', 'upgrade_pristine_emblem'],
  conditions: { 'global.target_parried': true, 'ability.ability_sleep_dagger.target_hit': false },
  combat: { distanceMeters: 20, headshotRate: 0.25, groundStaySeconds: 1.5 },
  target: { ...DEFAULT_TARGET, maxHealth: 5000, bulletResistPct: 35 },
});
const app = (left: BuildState): AppState => ({ mode: 'build', left, right: emptyBuild() });
const b64 = (o: unknown) => toBase64Url(JSON.stringify(o));

describe('share', () => {
  it('round-trips a build through the hash', () => {
    const hash = encodeHash(idx, app(sample()));
    expect(hash.startsWith('#b=')).toBe(true);
    const r = parseHash(idx, hash);
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      expect(r.state.left).toEqual(sample());
      expect(r.droppedItems).toBe(0);
    }
  });

  it('omits default target, distance and headshot fields', () => {
    const b = encodeBuild(idx, { ...sample(), combat: { distanceMeters: 0, headshotRate: 0, groundStaySeconds: 1.5 }, target: { ...DEFAULT_TARGET } });
    expect(b).not.toHaveProperty('d');
    expect(b).not.toHaveProperty('hs');
    expect(b).not.toHaveProperty('t');
    expect(b?.a).toEqual([2, -1, 0, -1]);
  });

  it('round-trips unicode-safe base64url', () => {
    expect(fromBase64Url(toBase64Url('héllo — ✓'))).toBe('héllo — ✓');
  });

  it('drops removed item ids and counts them', () => {
    const r = parseHash(idx, '#b=' + b64({ v: 1, h: 13, b: 3, a: [-1, -1, -1, -1], i: [811521119, 424242] }));
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      expect(r.state.left.items).toEqual(['upgrade_chain_lightning']);
      expect(r.droppedItems).toBe(1);
    }
  });

  it('reports a removed hero as a friendly error', () => {
    const r = parseHash(idx, '#b=' + b64({ v: 1, h: 999, b: 3, a: [-1, -1, -1, -1], i: [] }));
    expect(r).toMatchObject({ kind: 'error' });
  });

  it('handles garbage without throwing', () => {
    for (const h of ['#b=%%%', '#b=abc', '#b=' + toBase64Url('not json'), '#b=' + b64({ nope: 1 }), '#zzz', '#c=' + b64([])]) {
      expect(parseHash(idx, h).kind).toBe('error');
    }
    expect(parseHash(idx, '').kind).toBe('none');
    expect(parseHash(idx, '#').kind).toBe('none');
  });

  it('rejects a future version with a specific message', () => {
    const r = parseHash(idx, '#b=' + b64({ v: 2, h: 13, b: 0, a: [-1, -1, -1, -1], i: [] }));
    expect(r.kind).toBe('error');
    if (r.kind === 'error') expect(r.message).toMatch(/newer version/);
  });

  it('round-trips a compare link', () => {
    const left = sample();
    const right = { ...sample(), items: ['upgrade_high_velocity_mag'], boons: 20 };
    const hash = encodeHash(idx, { mode: 'compare', left, right });
    expect(hash.startsWith('#c=')).toBe(true);
    const r = parseHash(idx, hash);
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      expect(r.state.mode).toBe('compare');
      expect(r.state.left).toEqual(left);
      expect(r.state.right).toEqual(right);
    }
  });

  it('decodeBuild ignores unknown condition ids and clamps duplicates', () => {
    const { state } = decodeBuild(idx, { v: 1, h: 13, b: 0, a: [-1, -1, -1, -1], i: [811521119, 811521119], c: { 'item.gone.x': 1, 'global.target_parried': 1 } });
    expect(state.items).toHaveLength(1);
    expect(state.conditions).toEqual({ 'global.target_parried': true });
  });
});
