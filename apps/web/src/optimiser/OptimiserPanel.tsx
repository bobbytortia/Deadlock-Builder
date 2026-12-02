/**
 * The Best build tab (docs/specs/build-optimiser.md §7, docs/specs/ui-overhaul.md §4): settings, Find / progress / Cancel /
 * Keep proving, the result card with its honest label, the buy order, the item cards and the alternatives. Loaded lazily;
 * the search itself runs in a Web Worker (useOptimiser).
 */
import { useEffect, useMemo, useState } from 'react';
import { buildProblem, scoringView, type BuyStage, type OptimiseRequest, type Scored } from '@dbm/optimiser';
import type { Dataset } from '@dbm/schema';
import type { Hero } from '@dbm/schema';
import { useData } from '../data/dataset';
import { fmt } from '../format';
import { emptyBuild, type AppState, type BuildState } from '../state/build';
import { Button } from '../ui/Button';
import { Panel, PanelHeader } from '../ui/Panel';
import { SectionTitle } from '../ui/SectionTitle';
import { Skeleton } from '../ui/Skeleton';
import { Alternatives } from './Alternatives';
import { BuyOrder } from './BuyOrder';
import { ItemCards } from './ItemCards';
import { ResultCard } from './ResultCard';
import { SettingsBar } from './SettingsBar';
import { toRequest, type OptSettings, type RunSettings } from './settings';
import { useOptimiser, type WorkerLike } from './useOptimiser';
import { draftFor, measureApprox, resultLabel, stateFor } from './view';
import css from './OptimiserPanel.module.css';

export interface OptimiserPanelProps {
  hero: Hero;
  /** The Build tab's build: its conditions, combat and target settings are what the search scores under. */
  left: BuildState;
  opt: OptSettings;
  onOptChange(o: OptSettings): void;
  /** Load a build into the calculator (and show the Build tab). */
  onOpen(state: BuildState): void;
  /** Tests pass a worker double. */
  makeWorker?: () => WorkerLike;
}

const HINT = 'Try to lower the green minimum or the minimum EHP, remove a lock or exclude, or raise the souls.';
/**
 * Request identity without the time limit (which only extensions change), as scored: with always-on only the view drops the
 * Build tab's conditions, so changing them doesn't make a result stale.
 */
const reqKey = (dataset: Dataset, r: OptimiseRequest) => JSON.stringify({ ...scoringView(dataset, r).req, timeLimitMs: undefined });

interface Ran {
  settings: RunSettings;
  opt: OptSettings;
}

export default function OptimiserPanel({ hero, left, opt, onOptChange, onOpen, makeWorker }: OptimiserPanelProps) {
  const { dataset } = useData();
  const o = useOptimiser(makeWorker);
  const [ran, setRan] = useState<Ran | null>(null);
  const { conditions, combat, target } = left;
  const req = useMemo(() => toRequest(hero.key, opt, { conditions, combat, target }), [hero.key, opt, conditions, combat, target]);
  // spec 6.6 item 7: infeasible settings are named before any search runs (buildProblem is about 1 ms)
  const infeasible = useMemo(() => {
    const p = buildProblem(dataset, req);
    return 'status' in p ? p.reason : null;
  }, [dataset, req]);

  const running = o.state === 'running';
  const found = o.result && o.result.status !== 'infeasible' ? o.result : null;
  const workerInfeasible = o.result && o.result.status === 'infeasible' ? o.result.reason : null;
  // phase 1 reports each improvement (its EHP is not worked out yet); phase 2 reports each better build it proves against
  const preview = !found && running ? (o.progress?.best ?? null) : null;
  const best = found?.best ?? preview;
  const runReq = o.request;
  const stale = runReq !== null && best !== null && reqKey(dataset, runReq) !== reqKey(dataset, req);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [running]);
  const sinceStart = running && o.startedAt !== null ? Math.max(0, now - o.startedAt) : 0;
  const elapsedMs = (found?.elapsedMs ?? 0) + sinceStart;
  const evaluated = running ? (o.progress?.evaluated ?? found?.evaluated ?? 0) : (found?.evaluated ?? 0);
  const meta = `${fmt(evaluated, 0)} builds · ${fmt(elapsedMs / 1000, 1)} s`;

  const find = () => {
    if (infeasible || running) return;
    setRan({ settings: { conditions, combat, target }, opt });
    o.run(req);
  };
  const settingsRan = ran?.settings ?? { conditions, combat, target };
  const open = (s: Pick<Scored, 'items' | 'abilities'>, souls?: number) => {
    if (runReq) onOpen(stateFor(dataset, runReq, settingsRan, s, souls));
  };
  const shareApp: AppState | null =
    found && runReq ? { mode: 'build', left: stateFor(dataset, runReq, settingsRan, found.best), right: emptyBuild(), opt: ran?.opt ?? opt } : null;
  const bestApprox = useMemo(
    () => (found && runReq ? measureApprox(dataset, runReq, draftFor(dataset, runReq, found.best)) : null),
    [dataset, runReq, found],
  );

  const phaseText = found ? 'Proving' : o.progress?.phase === 2 ? 'Proving' : 'Searching';
  const unmodelled = dataset.items.filter((i) => i.modelStatus === 'unmodelled').map((i) => i.name);
  const uncounted = useMemo(
    () => dataset.abilities.filter((a) => a.heroKey === hero.key && a.modelStatus === 'unmodelled').map((a) => a.name),
    [dataset, hero.key],
  );
  const uncountedList = uncounted.length > 1 ? `${uncounted.slice(0, -1).join(', ')} and ${uncounted.at(-1)}` : (uncounted[0] ?? '');

  return (
    <div className={css.panel}>
      <Panel label="Best build settings" className={css.settingsPanel}>
        <PanelHeader title="Find the best build" meta={`for ${hero.name} · target, distance, headshots and conditions come from the Build tab`} />
        <SettingsBar opt={opt} onChange={onOptChange} />
        <div className={css.findRow}>
          <Button variant="primary" onClick={find} disabled={infeasible !== null || running}>
            Find best build
          </Button>
          <div className={css.progress}>
            {running ? <span className={css.spinner} aria-hidden="true">&#10227;</span> : null}
            {/* Only the phase and the outcome are live: the counter and timer change four times a second. */}
            <span role="status" aria-label="Search progress">
              {running ? `${phaseText}…` : found ? 'Done' : ''}
            </span>
            {running || found ? (
              <span className={running ? undefined : css.muted} aria-hidden="true" data-testid="opt-counter">
                {meta}
              </span>
            ) : null}
            {running ? <Button size="sm" onClick={o.cancel}>Cancel</Button> : null}
          </div>
        </div>
        {infeasible && !running ? (
          <div className={css.alert} role="alert">
            <strong>These settings can&apos;t be met.</strong> {infeasible} <span className={css.muted}>{HINT}</span>
          </div>
        ) : null}
        {workerInfeasible && !infeasible ? (
          <div className={css.alert} role="alert">
            <strong>No build found.</strong> {workerInfeasible} <span className={css.muted}>{HINT}</span>
          </div>
        ) : null}
        {o.state === 'error' ? (
          <div className={css.alert} role="alert">
            <strong>The optimiser stopped.</strong> {o.error} <span className={css.muted}>Press Find best build to try again.</span>
          </div>
        ) : null}
        {unmodelled.length ? (
          <p className={css.note}>
            {unmodelled.join(', ')} {unmodelled.length > 1 ? 'are' : 'is'} not modelled, so {unmodelled.length > 1 ? 'they are' : 'it is'} never recommended.
          </p>
        ) : null}
        {uncounted.length ? (
          <p className={css.note}>
            Not counted yet: {uncountedList}. {uncounted.length > 1 ? 'Their' : 'Its'} effects aren&apos;t modelled yet, so this hero&apos;s builds may be scored lower than they should.
          </p>
        ) : null}
      </Panel>

      {best && runReq ? (
        <ResultCard
          hero={hero}
          req={runReq}
          best={best}
          label={found ? resultLabel(found, o.resultMs, o.resultExtended, runReq.alwaysOnOnly === true) : null}
          noGreenEhp={found ? found.noGreenEhp : null}
          searchPhase={found ? null : (o.progress?.phase ?? 1)}
          conditionsRelied={found ? found.conditionsRelied : null}
          meta={meta}
          shareApp={shareApp}
          canExtend={o.canExtend}
          nextTotalMs={o.nextTotalMs}
          onExtend={o.extend}
          onOpen={() => open(best)}
          stale={stale}
        />
      ) : running ? (
        <Panel label="Searching" className={css.result}>
          <Skeleton lines={4} height={18} />
          <p className={css.muted}>Searching for a first good build&hellip;</p>
        </Panel>
      ) : !found && !workerInfeasible ? (
        <p className={css.intro}>
          Pick the souls and what to maximise, then Find best build. The search keeps at least the green items you ask for,
          says whether the result is proven best, and explains when to buy each item and what it does for you.
        </p>
      ) : null}

      {found && runReq ? (
        <>
          <section className={css.section} aria-label="Buy order">
            <SectionTitle as="h3">Buy order</SectionTitle>
            {o.details === null || o.details.status === 'loading' ? (
              <div className={css.loading}>
                <Skeleton lines={3} height={16} />
                <p className={css.muted}>Working out the buy order and item breakdown&hellip;</p>
              </div>
            ) : o.details.status === 'error' ? (
              <p className={css.muted} role="note">Couldn&apos;t work out the buy order: {o.details.message}</p>
            ) : (
              <BuyOrder req={runReq} order={o.details.order} onOpen={(st: BuyStage) => open(st, st.souls)} />
            )}
          </section>
          {o.details?.status === 'ok' && bestApprox ? (
            <section className={css.section} aria-label="Items">
              <SectionTitle as="h3">Items</SectionTitle>
              <ItemCards req={runReq} value={found.best.value} items={o.details.items} approx={bestApprox} />
            </section>
          ) : null}
          <section className={css.section} aria-label="Alternatives">
            <SectionTitle as="h3">Alternatives</SectionTitle>
            <Alternatives req={runReq} best={found.best} alternatives={found.alternatives} onOpen={(a) => open(a)} />
          </section>
        </>
      ) : null}
    </div>
  );
}
