/** Item win rates in a specific lane matchup from deadlock-api. Pure apart from the injected getter. */
import { CommunityDataError } from './normalise.ts';
import type { BuildWindow, Getter } from './fetch.ts';
import { statsUrl } from './fetch.ts';

export const LANE_END_S = 600;
export const MIN_GAMES = 200;
export const MIN_LIFT_PTS = 2;
export const DATA_ONLY_TOP = 5;
export const NEAR_ZERO_PCT = 1;

const API = 'https://api.deadlock-api.com/v1';

export function itemStatsUrl(heroId: number, enemyHeroId: number, window: BuildWindow, nowMs: number): string {
  // Same window rule as Community builds: reuse statsUrl's min_unix_timestamp.
  const since = new URL(statsUrl(heroId, window, nowMs)).searchParams.get('min_unix_timestamp') ?? '0';
  return `${API}/analytics/item-stats?hero_id=${heroId}&enemy_hero_ids=${enemyHeroId}&same_lane_filter=true&max_bought_at_s=${LANE_END_S}&min_unix_timestamp=${since}`;
}

export interface ItemStat {
  itemId: number;
  wins: number;
  matches: number;
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

export function parseItemStats(raw: unknown): ItemStat[] {
  if (!Array.isArray(raw)) throw new CommunityDataError('unexpected item-stats shape: not an array');
  const out: ItemStat[] = [];
  for (const r of raw as unknown[]) {
    const o = r as { item_id?: unknown; wins?: unknown; matches?: unknown } | null;
    if (o && isNum(o.item_id) && isNum(o.wins) && isNum(o.matches)) out.push({ itemId: o.item_id, wins: o.wins, matches: o.matches });
  }
  return out;
}

export interface MatchupCell {
  winPct: number | null;
  games: number;
  liftPts: number | null;
}

export function matchupView(rows: ItemStat[]): { baselinePct: number; byItem: Map<number, MatchupCell> } {
  const wins = rows.reduce((a, r) => a + r.wins, 0);
  const matches = rows.reduce((a, r) => a + r.matches, 0);
  const baselinePct = matches > 0 ? (100 * wins) / matches : 0;
  const byItem = new Map<number, MatchupCell>();
  for (const r of rows) {
    const ok = r.matches >= MIN_GAMES;
    const winPct = ok ? (100 * r.wins) / r.matches : null;
    byItem.set(r.itemId, { winPct, games: r.matches, liftPts: winPct === null ? null : winPct - baselinePct });
  }
  return { baselinePct, byItem };
}

export function dataOnly(view: ReturnType<typeof matchupView>, mathsPct: ReadonlyMap<number, number>): number[] {
  const hits: Array<{ id: number; lift: number }> = [];
  for (const [id, c] of view.byItem) {
    if (c.games < MIN_GAMES || c.liftPts === null || c.liftPts < MIN_LIFT_PTS) continue;
    if (Math.abs(mathsPct.get(id) ?? 0) >= NEAR_ZERO_PCT) continue;
    hits.push({ id, lift: c.liftPts });
  }
  return hits.sort((a, b) => b.lift - a.lift).slice(0, DATA_ONLY_TOP).map((h) => h.id);
}

export async function fetchMatchup(
  heroId: number,
  enemyHeroId: number,
  window: BuildWindow,
  get: Getter,
  opts: { signal?: AbortSignal; nowMs?: number } = {},
): Promise<ItemStat[]> {
  const { signal } = opts;
  let raw: unknown;
  try {
    raw = await get(itemStatsUrl(heroId, enemyHeroId, window, opts.nowMs ?? Date.now()), signal);
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new CommunityDataError(`item-stats request failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  return parseItemStats(raw);
}
