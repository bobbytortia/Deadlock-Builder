/** Item win rates for each lane enemy (lane-mode spec §8). Failures are reported as `error` per enemy, never thrown. */
import { useEffect, useMemo, useState } from 'react';
import { fetchMatchup, matchupView, type BuildWindow, type Getter } from '@dbm/builds';
import { browserGetter, CACHE_TTL_MS, windowKey } from '../community/source';

export type MatchupView = ReturnType<typeof matchupView>;
export type MatchupState = { status: 'loading' | 'ok' | 'error'; view?: MatchupView };

/** Same window rule as Community builds (14 days; the caller passes `sincePatch` when that is chosen). */
export const DEFAULT_WINDOW: BuildWindow = { kind: 'days', days: 14 };

const cache = new Map<string, { at: number; view: MatchupView }>();
const key = (hero: number, enemy: number, w: BuildWindow) => `${hero}:${enemy}:${windowKey(w)}`;

/** Test hook: forget the cache. */
export function clearMatchupCache(): void {
  cache.clear();
}

function cached(k: string, now: number): MatchupView | null {
  const e = cache.get(k);
  return e && now - e.at < CACHE_TTL_MS ? e.view : null;
}

/** Loads one matchup. Rejects (with a plain Error) on a failure or when there is no data; throws on abort. */
async function load(hero: number, enemy: number, w: BuildWindow, get: Getter, signal: AbortSignal): Promise<MatchupView> {
  const k = key(hero, enemy, w);
  const hit = cached(k, Date.now());
  if (hit) return hit;
  const rows = await fetchMatchup(hero, enemy, w, get, { signal });
  if (rows.length === 0) throw new Error('no match data');
  const view = matchupView(rows);
  cache.set(k, { at: Date.now(), view });
  return view;
}

export function useMatchups(
  heroId: number | null,
  enemyIds: number[],
  window: BuildWindow = DEFAULT_WINDOW,
  get: Getter = browserGetter,
): Map<number, MatchupState> {
  const wKey = windowKey(window);
  const enemyKey = enemyIds.join(',');
  const runKey = `${heroId}|${enemyKey}|${wKey}`;
  const [done, setDone] = useState<{ runKey: string; byEnemy: Map<number, MatchupState> }>({ runKey: '', byEnemy: new Map() });

  useEffect(() => {
    if (heroId === null || enemyIds.length === 0) return;
    const ctl = new AbortController();
    const hero = heroId;
    for (const enemy of enemyIds) {
      const set = (s: MatchupState) => {
        if (ctl.signal.aborted) return; // a late response for an earlier pick
        setDone((d) => ({ runKey, byEnemy: new Map(d.runKey === runKey ? d.byEnemy : []).set(enemy, s) }));
      };
      load(hero, enemy, window, get, ctl.signal).then(
        (view) => set({ status: 'ok', view }),
        () => set({ status: 'error' }),
      );
    }
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runKey, get]);

  return useMemo(() => {
    const out = new Map<number, MatchupState>();
    if (heroId === null) return out;
    for (const e of enemyIds) {
      const hit = cached(key(heroId, e, window), Date.now());
      out.set(e, hit ? { status: 'ok', view: hit } : ((done.runKey === runKey ? done.byEnemy.get(e) : undefined) ?? { status: 'loading' }));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, runKey]);
}
