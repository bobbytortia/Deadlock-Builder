import { useMemo } from 'react';
import type { OptimiseRequest, Scored } from '@dbm/optimiser';
import type { Hero } from '@dbm/schema';
import { ShareButton } from '../components/ShareButton';
import { useData } from '../data/dataset';
import { fmt } from '../format';
import type { AppState } from '../state/build';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ItemTile } from '../ui/ItemTile';
import { Panel, PanelHeader } from '../ui/Panel';
import { StatCard } from '../ui/StatCard';
import { measureDecimals, measureHint, measureLabel } from './settings';
import { boonsAt, draftFor, EHP_ASSUMPTION, measureApprox, tiersText, type Label } from './view';
import css from './OptimiserPanel.module.css';

const EHP_TIP =
  'Effective health: the damage you can take from the bullet/spirit mix set above, after your resists. Healing, lifesteal, barriers and shields are ignored.';

interface Props {
  hero: Hero;
  req: OptimiseRequest;
  best: Scored;
  /** null while the search is still running (a best-so-far preview). */
  label: Label | null;
  noGreenEhp: number | null;
  /** The search phase of a preview (null for a finished result): 1 still searching, 2 proving. */
  searchPhase: 1 | 2 | null;
  conditionsRelied: string[] | null;
  /** "41 200 builds · 2.3 s" */
  meta: string;
  /** Link for Copy link: the best build and the optimiser settings. */
  shareApp: AppState | null;
  canExtend: boolean;
  /** The proof-time total Keep proving would run to (the next run gets all of it). */
  nextTotalMs: number;
  onExtend(): void;
  onOpen(): void;
  stale: boolean;
}

/** "of 9,200 total · abilities 1,999 (25%)" under a Spirit or Gun fight value; none for Any or without the split. */
function fightBreakdown(spec: OptimiseRequest['measure'], f: Scored['fight']): string | undefined {
  if (spec.kind !== 'fight' || !f || (spec.damage !== 'gun' && spec.damage !== 'spirit')) return undefined;
  const total = `of ${fmt(f.total, 0)} total`;
  if (spec.damage === 'gun' || f.spirit <= 0) return total;
  return `${total} · abilities ${fmt(f.abilities, 0)} (${Math.round((f.abilities / f.spirit) * 100)}%)`;
}

/** The result hero card: the honest label, the measure and EHP, the build, and Open / Copy link / Keep proving. */
export function ResultCard({ hero, req, best, label, noGreenEhp, searchPhase, conditionsRelied, meta, shareApp, canExtend, nextTotalMs, onExtend, onOpen, stale }: Props) {
  const { dataset, itemByKey } = useData();
  // Keyed on the build, not the `best` object: phase 2 re-sends its best (a new object) up to 5 times a second, and the
  // engine pass behind the badge must not re-run on the main thread for each (final review 8).
  const items = best.items;
  const abilities = best.abilities;
  const buildKey = `${items.join(',')}|${abilities.join(',')}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `buildKey` stands for items and abilities
  const approx = useMemo(() => measureApprox(dataset, req, draftFor(dataset, req, { items, abilities })), [dataset, req, buildKey]);
  const decimals = measureDecimals(req.measure);
  const share = Math.round((req.bulletShare ?? 0.5) * 100);
  const fightHint = fightBreakdown(req.measure, best.fight);
  // phase 1's progress builds carry no EHP yet (the optimiser reports 0 for them)
  const ehpKnown = searchPhase !== 1;

  return (
    <Panel brackets label="Best build result" className={css.result} data-testid="opt-result">
      <PanelHeader title={`Best build · ${hero.name}`} meta={meta} />
      <div className={css.label} data-testid="opt-label">
        {label === null ? (
          <>
            <Badge kind="neutral">Best so far</Badge>
            <span className={css.labelDetail}>{searchPhase === 2 ? 'searching for proof…' : 'still searching…'}</span>
          </>
        ) : label.proven ? (
          <>
            <Badge kind="proven" tip="No build under these settings scores higher: the search covered every possibility (under the engine's model).">
              &#10004; Proven best
            </Badge>
            <span className={css.labelDetail}>{label.detail}</span>
          </>
        ) : (
          <>
            <Badge kind="neutral" tip="A better build may exist: the proof did not finish. The gap, when shown, is how far the best possible build could be above this one.">
              Best found · not proven
            </Badge>
            {label.detail ? <span className={css.labelDetail}>{label.detail}</span> : null}
            {label.cutShort ? <span className={css.cutShort}>{label.cutShort}</span> : null}
          </>
        )}
      </div>

      <div className={css.heroStats}>
        <StatCard
          data-testid="opt-measure"
          size="lg"
          label={measureLabel(req.measure)}
          hint={fightHint ?? measureHint(req.measure)}
          value={best.value}
          format={(n) => fmt(n, decimals)}
          approximate={approx.approximate}
          assumptions={approx.assumptions}
        />
        <StatCard
          data-testid="opt-ehp"
          size="lg"
          label="EHP"
          value={ehpKnown ? best.ehp : null}
          format={(n) => fmt(n, 0)}
          hint={
            !ehpKnown
              ? 'worked out when the first search ends'
              : noGreenEhp !== null
                ? `no greens: ${fmt(noGreenEhp, 0)} · ${share}% bullets`
                : `${share}% bullets`
          }
          labelTip={EHP_TIP}
          approximate={ehpKnown}
          assumptions={[EHP_ASSUMPTION]}
        />
      </div>

      <ul className={css.buildItems} aria-label="Items">
        {best.items.map((k) => {
          const it = itemByKey.get(k);
          return (
            <li key={k}>
              <ItemTile name={it?.name ?? k} image={it?.image ?? null} category={it?.slot ?? 'weapon'} tier={it?.tier} cost={it?.cost} size="sm" />
            </li>
          );
        })}
      </ul>
      <p className={css.muted}>
        Level {boonsAt(dataset, req.souls)} &middot; abilities {tiersText(best.abilities)}
      </p>

      {label !== null ? (
        <div className={css.actions}>
          <Button variant="primary" onClick={onOpen}>Open in calculator</Button>
          {shareApp ? <ShareButton app={shareApp} label="Copy link" variant="default" /> : null}
          {canExtend ? (
            <Button onClick={onExtend} title="Run the proof again from this build, with the time so far plus 30 s (2 minutes at most)">
              Keep proving (up to {fmt(nextTotalMs / 1000, 0)} s)
            </Button>
          ) : null}
        </div>
      ) : null}

      {stale ? (
        <p className={css.stale} role="note">
          Your settings have changed since this search. Find again to use them; Open still uses the settings it ran with.
        </p>
      ) : null}

      {req.alwaysOnOnly ? (
        <div className={css.relied}>
          <h3 className={css.subTitle}>Counts always-on effects only</h3>
          <p className={css.muted}>
            Every condition is off: no buffs assumed active, no stacks, no range or health bonuses. Ramps build up over the
            {req.measure.kind === 'fight' ? ' fight' : ` ${req.rampWindowSeconds ?? 10} s ramp window`}. Open uses your Build-tab
            settings, so the Build tab may show more.
          </p>
        </div>
      ) : conditionsRelied ? (
        <div className={css.relied}>
          <h3 className={css.subTitle}>This result assumes</h3>
          {conditionsRelied.length ? (
            <ul className={css.reliedList}>
              {conditionsRelied.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          ) : (
            <p className={css.muted}>No condition setting moves this result by 0.5% or more.</p>
          )}
        </div>
      ) : null}
    </Panel>
  );
}
