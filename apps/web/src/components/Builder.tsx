import { lazy, Suspense, useState } from 'react';
import { lazyWithRetry } from './LazyBoundary';
import { useData } from '../data/dataset';
import { toDraft } from '../state/build';
import type { AppAction, AppState, BuildAction } from '../state/build';
import { useReport } from '../hooks';
import { AbilitiesPanel } from './AbilitiesPanel';
import { BuilderHeader } from './BuilderHeader';
import { ConditionsPanel } from './ConditionsPanel';
import { ItemSlots } from './ItemSlots';
import { BreakdownSection, ResultsBoundary, ResultsPanel } from './Results';
import { ShareButton } from './ShareButton';
import { Shop } from './Shop';
import { TargetPanel } from './TargetPanel';
import s from '../styles/ui.module.css';

// Charts (recharts) load as their own chunk.
// The community panel (and the builds snapshot it falls back to) load only when the tab is opened.
const CommunityPanel = lazyWithRetry(() => import('../community/CommunityPanel'), {
  message: "Couldn't load community builds.",
  loading: 'Loading community builds\u2026',
});
const Charts = lazy(() => import('./Charts').then((m) => ({ default: m.Charts })));

export function Builder({ app, dispatch }: { app: AppState; dispatch: (a: AppAction) => void }) {
  const build = app.left;
  const { heroByKey } = useData();
  const [tab, setTab] = useState<'mine' | 'community'>('mine');
  const heroId = build.heroKey ? heroByKey.get(build.heroKey)?.id : undefined;
  const d = (action: BuildAction) => dispatch({ type: 'build', side: 'left', action });
  const draft = toDraft(build);
  const report = useReport(draft);
  const ok = report.status === 'ok' ? report.report : null;
  const share = <ShareButton app={app} />;
  return (
    <>
      <BuilderHeader
        build={build}
        dispatch={d}
        report={ok}
        onChangeHero={() => d({ type: 'selectHero', heroKey: null })}
        extra={
          <div className={s.row}>
            {share}
            <button className={s.btn} onClick={() => dispatch({ type: 'enterCompare' })}>Compare</button>
          </div>
        }
      />
      <div className={s.mainTabs} role="tablist" aria-label="Builder view">
        <button role="tab" aria-selected={tab === 'mine'} className={s.mainTab} onClick={() => setTab('mine')}>My build</button>
        <button role="tab" aria-selected={tab === 'community'} className={s.mainTab} onClick={() => setTab('community')}>Community builds</button>
      </div>
      {tab === 'community' && heroId !== undefined ? (
        <CommunityPanel heroId={heroId} left={build} dispatch={dispatch} onOpened={() => setTab('mine')} />
      ) : null}
      <div hidden={tab !== 'mine'}>
      <div className={s.layout}>
        <div className={s.stack}>
          <AbilitiesPanel build={build} dispatch={d} warnings={ok?.warnings} />
          <ItemSlots build={build} dispatch={d} />
          <Shop build={build} dispatch={d} />
        </div>
        <div className={s.stack}>
          <ResultsBoundary shareLink={share} resetKey={report}>
            <ResultsPanel state={report} shareLink={share} />
          </ResultsBoundary>
          <ConditionsPanel build={build} dispatch={d} />
          <TargetPanel build={build} dispatch={d} />
        </div>
      </div>
      {ok ? (
        <section className={`${s.panel} ${s.fullWidth}`} aria-label="Breakdown">
          <h2>Damage breakdown</h2>
          <ResultsBoundary shareLink={share} resetKey={report}>
            <BreakdownSection report={ok} />
          </ResultsBoundary>
        </section>
      ) : null}
      {draft && ok ? (
        <div style={{ marginTop: 14 }}>
          <ResultsBoundary shareLink={share} resetKey={report}>
            <Suspense fallback={<p className={s.muted}>Loading charts&hellip;</p>}>
              <Charts draft={draft} report={ok} />
            </Suspense>
          </ResultsBoundary>
        </div>
      ) : null}
      </div>
    </>
  );
}
