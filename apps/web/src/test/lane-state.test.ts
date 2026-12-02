import { describe, expect, it } from 'vitest';
import type { CommunityBuild, CommunityBuildsFile, Dataset } from '@dbm/schema';
import { indexDataset } from '../data/dataset';
import { appReducer, emptyBuild, initialApp } from '../state/build';
import type { AppState } from '../state/build';
import { encodeHash, fromBase64Url, parseHash, toBase64Url } from '../state/share';
import { DEFAULT_LANE, decodeLane, encodeLane, normaliseLane, toLaneRequest } from '../lane/settings';
import { loadLoadoutBuilds, mostPlayedBuild } from '../lane/loadoutBuilds';
import { makeFixture } from '@fixture';

const base = makeFixture();
const h0 = base.heroes[0]!;
const ds: Dataset = {
  ...base,
  heroes: [
    h0,
    ...[2, 3, 4].map((n) => ({ ...h0, id: h0.id + n * 1000, key: `hero_x${n}`, name: `X${n}` })),
  ],
};
const idx = indexDataset(ds);
const [A, B, C, D] = ds.heroes.map((h) => h.key) as [string, string, string, string];
const lane = (p: string | null, e1: string | null, e2: string | null, souls = 3000, window = 10) => ({ partner: p, enemies: [e1, e2] as [string | null, string | null], souls, window });
const app = (l?: ReturnType<typeof lane>): AppState => ({
  ...initialApp(),
  left: { ...emptyBuild(), heroKey: A },
  ...(l ? { lane: l } : {}),
});
const b64 = (o: unknown) => toBase64Url(JSON.stringify(o));

describe('normaliseLane', () => {
  it('drops your hero, duplicates and a partner who is an enemy (Review Focus 1)', () => {
    expect(normaliseLane(lane(A, A, B), A)).toEqual(lane(null, B, null));
    expect(normaliseLane(lane(null, B, B), A)).toEqual(lane(null, B, null));
    expect(normaliseLane(lane(B, B, C), A)).toEqual(lane(null, B, C));
  });
  it('moves a lone enemy 2 into slot 1 and clamps numbers', () => {
    expect(normaliseLane(lane(null, null, C, 1, 99), A)).toEqual(lane(null, C, null, 800, 30));
    expect(normaliseLane(lane(null, B, null, 99999, 1), A)).toEqual(lane(null, B, null, 9000, 3));
    expect(normaliseLane(lane(null, B, null, NaN, NaN), A)).toEqual(lane(null, B, null, 3000, 10));
  });
});

describe('lane share link', () => {
  it('encodes nothing at the defaults', () => {
    expect(encodeLane(idx, DEFAULT_LANE)).toBeNull();
    expect(encodeHash(idx, app(DEFAULT_LANE))).toBe(encodeHash(idx, app()));
  });
  it('round-trips partner + two enemies', () => {
    const l = lane(B, C, D, 5000, 15);
    const r = parseHash(idx, encodeHash(idx, app(l)));
    expect(r.kind === 'ok' && r.state.lane).toEqual(l);
  });
  it('round-trips one enemy and no partner', () => {
    const l = lane(null, C, null);
    const r = parseHash(idx, encodeHash(idx, app(l)));
    expect(r.kind === 'ok' && r.state.lane).toEqual(l);
  });
  it('a link without l parses exactly as before', () => {
    const r = parseHash(idx, encodeHash(idx, app()));
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') expect(r.state).not.toHaveProperty('lane');
  });
  it('malformed l is ignored; the build still opens', () => {
    const b = JSON.parse(fromBase64Url(encodeHash(idx, app()).slice(3))) as object;
    for (const bad of ['x', 5, [1], { e: 'no' }, { e: [1, 2, 3] }, { s: 5 }, { t: 1000 }, { p: -2 }]) {
      const r = parseHash(idx, '#b=' + b64({ ...b, l: bad }));
      expect(r.kind).toBe('ok');
      if (r.kind === 'ok') expect(r.state).not.toHaveProperty('lane');
    }
  });
  it('an unknown hero id becomes an empty slot', () => {
    expect(decodeLane(idx, { p: 99999, e: [ds.heroes[1]!.id, 99999] })).toEqual(lane(null, B, null));
  });
  it('your own hero in a link is dropped', () => {
    const l = encodeLane(idx, lane(null, A, B));
    const b = JSON.parse(fromBase64Url(encodeHash(idx, app()).slice(3))) as object;
    const r = parseHash(idx, '#b=' + b64({ ...b, l }));
    expect(r.kind === 'ok' && r.state.lane).toEqual(lane(null, B, null));
  });
});

describe('app state', () => {
  it('setLane normalises against your hero', () => {
    const s = appReducer(app(), { type: 'setLane', lane: lane(A, B, B) });
    expect(s.lane).toEqual(lane(null, B, null));
  });
  it('changing your hero clears a lane pick that now duplicates it', () => {
    const s0 = app(lane(null, B, C));
    const s = appReducer(s0, { type: 'build', side: 'left', action: { type: 'selectHero', heroKey: B } });
    expect(s.lane).toEqual(lane(null, C, null));
  });
});

describe('toLaneRequest', () => {
  it('is null until an enemy is picked, then uses the Build tab settings', () => {
    expect(toLaneRequest(DEFAULT_LANE, app().left, {})).toBeNull();
    const r = toLaneRequest(lane(B, C, null, 2000, 8), app().left, {});
    expect(r).toMatchObject({ heroKey: A, partnerKey: B, enemyKeys: [C], souls: 2000, windowSeconds: 8 });
    expect(r?.settings.combat).toEqual(app().left.combat);
    expect(r?.settings.conditions).toEqual(app().left.conditions);
  });

  it("ruling R14: My build's target (current health included) does not change the lane request", () => {
    const l = lane(B, C, D);
    const left = app().left;
    const r = toLaneRequest(l, left, {});
    expect(r?.settings.target.currentHealthPct).toBe(100);
    const lowHp = toLaneRequest(l, { ...left, target: { ...left.target, currentHealthPct: 25 } }, {});
    expect(lowHp).toEqual(r);
    const tanky = toLaneRequest(l, { ...left, target: { ...left.target, maxHealth: 9000, bulletResistPct: 40 } }, {});
    expect(tanky).toEqual(r);
  });
});

describe('loadLoadoutBuilds', () => {
  const file = (builds: CommunityBuild[]) => async () => ({ builds }) as unknown as CommunityBuildsFile;
  const mk = (id: number, heroId: number) => ({ id, heroId, stats: { matches: 10, wins: 5, windowDays: 14 } }) as unknown as CommunityBuild;

  it('picks per hero and is not failed when the snapshot loads', async () => {
    const r = await loadLoadoutBuilds(idx, [A, B], file([mk(1, ds.heroes[1]!.id)]));
    expect(r.failed).toBe(false);
    expect(r.builds[A]).toBeNull();
    expect(r.builds[B]?.id).toBe(1);
  });

  it('final review: a failed load gives all-null builds with failed set (not "no community build")', async () => {
    const r = await loadLoadoutBuilds(idx, [A, B], async () => {
      throw new Error('offline');
    });
    expect(r).toEqual({ builds: { [A]: null, [B]: null }, failed: true });
  });
});

describe('mostPlayedBuild', () => {
  const mk = (id: number, heroId: number, matches: number | null) =>
    ({ id, heroId, stats: matches === null ? null : { matches, wins: 0, windowDays: 14 } }) as unknown as CommunityBuild;
  it('picks the most matches, ties to the lowest id, null when none', () => {
    const bs = [mk(5, 1, 100), mk(3, 1, 100), mk(9, 1, 50), mk(1, 2, 999), mk(7, 3, null)];
    expect(mostPlayedBuild(bs, 1)?.id).toBe(3);
    expect(mostPlayedBuild(bs, 3)?.id).toBe(7);
    expect(mostPlayedBuild(bs, 4)).toBeNull();
  });
});
