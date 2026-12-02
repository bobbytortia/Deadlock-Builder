/**
 * The Lane tab's ranked items (lane-mode spec §6, §8): Item, Trade, Offence, Defence, Why and one match-data column per
 * enemy. A table from 768 px; below that, one card per item (no sideways scroll). Display only: every number comes from
 * the recommender (`RankedItem`) or deadlock-api (`matchupView`).
 */
import { useState } from 'react';
import { LANE_END_S, MIN_GAMES } from '@dbm/builds';
import type { RankedItem, Verdict } from '@dbm/optimiser';
import { Img } from '../components/Img';
import { useData } from '../data/dataset';
import { fmt, fmtSigned } from '../format';
import { Button } from '../ui/Button';
import type { MatchupState } from './useMatchups';
import css from './LanePanel.module.css';

export interface LaneEnemy {
  key: string;
  id: number;
  name: string;
}

/** "10:00": the lane end the match data counts items bought by. */
export const LANE_END = `${Math.floor(LANE_END_S / 60)}:${String(LANE_END_S % 60).padStart(2, '0')}`;

const pct = (n: number): string => `${fmt(n, 0)}%`;

/**
 * "you win trades: you take 55%, they take 61% (10 s)". When the enemies deal you nothing the trade is Infinity; that reads
 * "they deal no damage to you" instead of a number (Review Focus 4).
 */
export function verdictText(v: Verdict, windowSeconds: number): string {
  const none = v.inPct === 0 || !Number.isFinite(v.inPct);
  const head = none
    ? v.outPct > 0
      ? 'you win trades'
      : 'neither side deals damage'
    : v.trade > 1
      ? 'you win trades'
      : v.trade < 1
        ? 'you lose trades'
        : 'trades are even';
  const youTake = none ? 'they deal no damage to you' : `you take ${pct(v.inPct)}`;
  return `${head}: ${youTake}, they take ${pct(v.outPct)} (${fmt(windowSeconds, 0)} s)`;
}

/** A signed percent for a table cell: one decimal below 1%, so a small effect doesn't read as "+0%". `inf` for Infinity. */
export function signedPct(n: number, inf: string): string {
  if (n === Infinity) return inf;
  if (!Number.isFinite(n)) return '—';
  const decimals = n !== 0 && Math.abs(n) < 0.95 ? 1 : 0;
  return `${fmtSigned(n, decimals)}%`;
}

/** No effect on the trade: hidden behind "show all" (spec §6). */
export const noEffect = (r: RankedItem): boolean => r.valuePct === 0;

/** One match-data cell: "53% (+2)", "few games", "…" (loading) or "unavailable". */
export function matchCell(state: MatchupState | undefined, itemId: number, enemy: string): { text: string; title: string } {
  if (!state || state.status === 'loading') return { text: '…', title: 'Loading match data' };
  if (state.status === 'error' || !state.view) return { text: 'unavailable', title: `Match data unavailable vs ${enemy}` };
  const c = state.view.byItem.get(itemId);
  if (!c || c.winPct === null || c.liftPts === null) {
    return { text: 'few games', title: `${fmt(c?.games ?? 0, 0)} games bought by ${LANE_END} vs ${enemy} (a rate needs ${fmt(MIN_GAMES, 0)})` };
  }
  return {
    text: `${pct(c.winPct)} (${fmtSigned(Math.round(c.liftPts), 0)})`,
    title: `won ${pct(c.winPct)} of games where it was bought by ${LANE_END} vs ${enemy} (${fmt(c.games, 0)} games; average ${pct(state.view.baselinePct)})`,
  };
}

interface Props {
  ranked: RankedItem[];
  enemies: LaneEnemy[];
  matchups: Map<number, MatchupState>;
  /** Below 768 px: one card per item instead of the table. */
  cards: boolean;
}

const LABEL = 'Items ranked for this lane';

export function LaneTable({ ranked, enemies, matchups, cards }: Props) {
  const { itemByKey } = useData();
  const [all, setAll] = useState(false);
  const hidden = ranked.filter(noEffect).length;
  const rows = all ? ranked : ranked.filter((r) => !noEffect(r));

  const cells = (r: RankedItem) => {
    const it = itemByKey.get(r.key);
    return {
      name: it?.name ?? r.key,
      image: it?.image ?? null,
      trade: signedPct(r.valuePct, 'no damage to you'),
      offence: signedPct(r.offencePct, 'from none'),
      defence: signedPct(r.defencePct, 'no damage to you'),
      match: enemies.map((e) => ({ e, ...matchCell(matchups.get(e.id), it?.id ?? -1, e.name) })),
    };
  };

  const toggle =
    hidden > 0 ? (
      <Button size="sm" onClick={() => setAll((a) => !a)} aria-expanded={all}>
        {all ? 'Hide items with no effect' : `Show all (${hidden} more with no effect)`}
      </Button>
    ) : null;

  if (rows.length === 0 && hidden === 0) return <p className={css.muted}>No affordable item changes this trade.</p>;

  return (
    <div className={css.tableWrap}>
      {cards ? (
        <ul className={css.cards} aria-label={LABEL}>
          {rows.map((r) => {
            const c = cells(r);
            return (
              <li key={r.key} className={css.card}>
                <div className={css.cardHead}>
                  <Img src={c.image} name={c.name} alt="" width={32} />
                  <span className={css.itemName}>{c.name}</span>
                  <span className={css.cardTrade}>
                    <span className={css.cardTradeLabel}>Trade</span> {c.trade}
                  </span>
                </div>
                <dl className={css.cardStats}>
                  <div><dt>Offence</dt><dd>{c.offence}</dd></div>
                  <div><dt>Defence</dt><dd>{c.defence}</dd></div>
                  {c.match.map((m) => (
                    <div key={m.e.key}><dt>vs {m.e.name}</dt><dd title={m.title}>{m.text}</dd></div>
                  ))}
                </dl>
                <p className={css.why}>{r.why}</p>
              </li>
            );
          })}
        </ul>
      ) : (
        <table className={css.table} aria-label={LABEL}>
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col" className={css.num}>Trade</th>
              <th scope="col" className={css.num}>Offence</th>
              <th scope="col" className={css.num}>Defence</th>
              <th scope="col">Why</th>
              {enemies.map((e) => (
                <th key={e.key} scope="col" className={css.num}>vs {e.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const c = cells(r);
              return (
                <tr key={r.key}>
                  <th scope="row">
                    <span className={css.itemCell}>
                      <Img src={c.image} name={c.name} alt="" width={24} />
                      <span className={css.itemName}>{c.name}</span>
                    </span>
                  </th>
                  <td className={`${css.num} ${css.trade}`}>{c.trade}</td>
                  <td className={css.num}>{c.offence}</td>
                  <td className={css.num}>{c.defence}</td>
                  <td className={css.why}>{r.why}</td>
                  {c.match.map((m) => (
                    <td key={m.e.key} className={css.num} title={m.title}>{m.text}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {toggle}
    </div>
  );
}
