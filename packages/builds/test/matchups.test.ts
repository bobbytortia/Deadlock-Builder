import { describe, expect, it } from 'vitest';
import fixture from './fixtures/item-stats-infernus-vs-abrams.json';
import { CommunityDataError, DATA_ONLY_TOP, dataOnly, fetchMatchup, itemStatsUrl, matchupView, parseItemStats, statsUrl } from '../src/index.ts';

const NOW = 1_800_000_000_000;
const days = { kind: 'days', days: 14 } as const;
const since = { kind: 'sincePatch', sinceIso: '2026-11-20T00:00:00Z' } as const;

describe('itemStatsUrl', () => {
  it('has exactly the five query parameters', () => {
    const u = new URL(itemStatsUrl(1, 6, days, NOW));
    expect(u.origin + u.pathname).toBe('https://api.deadlock-api.com/v1/analytics/item-stats');
    expect([...u.searchParams.keys()].sort()).toEqual(['enemy_hero_ids', 'hero_id', 'max_bought_at_s', 'min_unix_timestamp', 'same_lane_filter']);
    expect(u.searchParams.get('hero_id')).toBe('1');
    expect(u.searchParams.get('enemy_hero_ids')).toBe('6');
    expect(u.searchParams.get('same_lane_filter')).toBe('true');
    expect(u.searchParams.get('max_bought_at_s')).toBe('600');
  });
  it('min_unix_timestamp follows the statsUrl window rule', () => {
    for (const w of [days, since]) {
      const want = new URL(statsUrl(1, w, NOW)).searchParams.get('min_unix_timestamp');
      expect(new URL(itemStatsUrl(1, 6, w, NOW)).searchParams.get('min_unix_timestamp')).toBe(want);
    }
  });
});

describe('parseItemStats', () => {
  it('drops rows without numeric item_id/wins/matches', () => {
    const rows = parseItemStats([
      { item_id: 1, wins: 5, matches: 10 },
      { item_id: '2', wins: 5, matches: 10 },
      { item_id: 3, wins: null, matches: 10 },
      { item_id: 4, wins: 5 },
      null,
    ]);
    expect(rows).toEqual([{ itemId: 1, wins: 5, matches: 10 }]);
  });
  it('throws CommunityDataError on a non-array', () => {
    expect(() => parseItemStats({ nope: 1 })).toThrow(CommunityDataError);
  });
  it('parses the fixture', () => {
    expect(parseItemStats(fixture)).toHaveLength(10);
  });
});

describe('matchupView', () => {
  // fixture note: one real row (item 668299740) was changed to 150 matches / 75 wins / 75 losses to test MIN_GAMES;
  // every other row is real and has thousands of games.
  // baseline = Σ wins / Σ matches = 119994 / 248854 over the 10 rows
  const BASELINE = (100 * 119994) / 248854;
  const view = matchupView(parseItemStats(fixture));
  it('baseline is the hand-computed sum ratio', () => {
    expect(view.baselinePct).toBeCloseTo(BASELINE, 9);
    expect(view.baselinePct).toBeCloseTo(48.2186, 3);
  });
  it('gives a rate and lift for a big row', () => {
    const c = view.byItem.get(7409189);
    expect(c?.games).toBe(50133);
    expect(c?.winPct).toBeCloseTo((100 * 24087) / 50133, 9);
    expect(c?.liftPts).toBeCloseTo((100 * 24087) / 50133 - BASELINE, 9);
  });
  it('is null below MIN_GAMES but still reports games', () => {
    expect(view.byItem.get(668299740)).toEqual({ winPct: null, games: 150, liftPts: null });
  });
  it('handles no rows', () => {
    expect(matchupView([]).baselinePct).toBe(0);
  });
});

describe('dataOnly', () => {
  const mk = (id: number, lift: number | null, games = 1000) =>
    [id, { winPct: lift === null ? null : 50 + lift, games, liftPts: lift }] as const;
  const view = (cells: Array<readonly [number, { winPct: number | null; games: number; liftPts: number | null }]>) => ({
    baselinePct: 50,
    byItem: new Map(cells),
  });
  it('requires lift >= MIN_LIFT_PTS, games >= MIN_GAMES, and near-zero maths', () => {
    const v = view([mk(1, 5), mk(2, 1.9), mk(3, 8, 150), mk(4, 6), mk(5, null, 150), mk(6, 2)]);
    expect(dataOnly(v, new Map([[4, 1]]))).toEqual([1, 6]); // 4 has |maths| = 1, not < 1
    expect(dataOnly(v, new Map([[4, 0.99]]))).toEqual([4, 1, 6]);
    expect(dataOnly(v, new Map([[4, -3]]))).toEqual([1, 6]);
  });
  it('sorts by lift descending and caps at the top 5', () => {
    const v = view(Array.from({ length: 8 }, (_, i) => mk(i + 1, 3 + i)));
    const out = dataOnly(v, new Map());
    expect(out).toHaveLength(DATA_ONLY_TOP);
    expect(out).toEqual([8, 7, 6, 5, 4]);
  });
});

describe('fetchMatchup', () => {
  it('passes the signal and url to the getter and returns parsed rows', async () => {
    const ac = new AbortController();
    const seen: Array<[string, AbortSignal | undefined]> = [];
    const rows = await fetchMatchup(1, 6, days, async (u, s) => (seen.push([u, s]), fixture), { signal: ac.signal, nowMs: NOW });
    expect(rows).toHaveLength(10);
    expect(seen).toEqual([[itemStatsUrl(1, 6, days, NOW), ac.signal]]);
  });
  it('wraps getter failures in CommunityDataError', async () => {
    await expect(fetchMatchup(1, 6, days, async () => Promise.reject(new Error('boom')), { nowMs: NOW })).rejects.toThrow(CommunityDataError);
  });
  it('rethrows when aborted', async () => {
    const ac = new AbortController();
    ac.abort();
    const err = new Error('aborted!');
    await expect(fetchMatchup(1, 6, days, async () => Promise.reject(err), { signal: ac.signal })).rejects.toBe(err);
  });
  it('throws on a malformed body', async () => {
    await expect(fetchMatchup(1, 6, days, async () => ({}), { nowMs: NOW })).rejects.toThrow(CommunityDataError);
  });
});
