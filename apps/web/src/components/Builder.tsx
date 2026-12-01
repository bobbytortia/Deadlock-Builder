import { lazy, Suspense, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { lazyWithRetry } from './LazyBoundary';
import { useData } from '../data/dataset';
import { toDraft } from '../state/build';
import type { AppAction, AppState, BuildAction } from '../state/build';
import { useReport } from '../hooks';
import { BestBuildPlaceholder } from '../shell/BestBuildPlaceholder';
import { HeroBanner } from '../shell/HeroBanner';
import shell from '../shell/Shell.module.css';
import { Drawer } from '../ui/Drawer';
import { TabPanel, Tabs } from '../ui/Tabs';
import { useMediaQuery, WIDE_QUERY } from './useMediaQuery';
import css from './Builder.module.css';
import { AbilitiesPanel } from './AbilitiesPanel';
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
  loading: 'Loading community builds…',
});
const Charts = lazy(() => import('./Charts').then((m) => ({ default: m.Charts })));

type View = 'build' | 'community' | 'best';
const VIEWS = [
  { id: 'build', label: 'Build' },
  { id: 'community', label: 'Community' },
  { id: 'best', label: 'Best build' },
] as const;
const TABS_ID = 'view';

export function Builder({ app, dispatch, notice }: { app: AppState; dispatch: (a: AppAction) => void; notice?: ReactNode }) {
  const build = app.left;
  const { heroByKey } = useData();
  const [tab, setTab] = useState<View>('build');
  const wide = useMediaQuery(WIDE_QUERY);
  const [shopOpen, setShopOpen] = useState(false);
  // Widening the window puts the shop back in its column; don't reopen the drawer if it narrows again.
  useEffect(() => {
    if (wide) setShopOpen(false);
  }, [wide]);
  const hero = build.heroKey ? heroByKey.get(build.heroKey) : undefined;
  const d = (action: BuildAction) => dispatch({ type: 'build', side: 'left', action });
  const draft = toDraft(build);
  const report = useReport(draft);
  const ok = report.status === 'ok' ? report.report : null;
  const share = <ShareButton app={app} />;
  if (!hero) return null;
  return (
    <>
      <HeroBanner
        hero={hero}
        build={build}
        dispatch={d}
        report={ok}
        tabs={<Tabs idBase={TABS_ID} label="Builder view" items={VIEWS} value={tab} onChange={setTab} />}
      />
      <div className={shell.container}>
        {notice}
        <TabPanel idBase={TABS_ID} id="community" active={tab === 'community'}>
          <CommunityPanel heroId={hero.id} left={build} dispatch={dispatch} onOpened={() => setTab('build')} />
        </TabPanel>
        <TabPanel idBase={TABS_ID} id="best" active={tab === 'best'}>
          <BestBuildPlaceholder />
        </TabPanel>
        <TabPanel idBase={TABS_ID} id="build" active={tab === 'build'} mount="always">
          {/* Three columns from 1200 px; below that the shop moves into a drawer (docs/specs/ui-overhaul.md §4). */}
          <div className={css.layout} data-testid="build-layout" data-layout={wide ? 'wide' : 'compact'}>
            {wide ? (
              <div className={css.shopCol} data-testid="shop-column">
                <Shop build={build} dispatch={d} stickyControls />
              </div>
            ) : null}
            <div className={css.buildCol} data-testid="build-column">
              <ItemSlots build={build} dispatch={d} onOpenShop={wide ? undefined : () => setShopOpen(true)} />
              <AbilitiesPanel build={build} dispatch={d} warnings={ok?.warnings} />
              <ConditionsPanel build={build} dispatch={d} defaultOpen={false} />
              <TargetPanel build={build} dispatch={d} defaultOpen={false} />
            </div>
            <div className={css.resultsCol} data-testid="results-column">
              <ResultsBoundary shareLink={share} resetKey={report}>
                <ResultsPanel state={report} shareLink={share} />
              </ResultsBoundary>
            </div>
          </div>
          {wide ? null : (
            <Drawer open={shopOpen} onClose={() => setShopOpen(false)} title="Shop" keepMounted>
              <Shop build={build} dispatch={d} variant="bare" stickyControls />
            </Drawer>
          )}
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
        </TabPanel>
      </div>
    </>
  );
}
