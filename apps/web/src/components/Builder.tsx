import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { lazyWithRetry } from './LazyBoundary';
import { useData } from '../data/dataset';
import { toDraft } from '../state/build';
import type { AppAction, AppState, BuildAction } from '../state/build';
import { useEhp, useReport } from '../hooks';
import { DEFAULT_OPT } from '../optimiser/settings';
import { DEFAULT_LANE } from '../lane/settings';
import { HeroBanner } from '../shell/HeroBanner';
import shell from '../shell/Shell.module.css';
import { Drawer, Sheet } from '../ui/Drawer';
import { TabPanel, tabId, Tabs } from '../ui/Tabs';
import { TWO_COLUMN_QUERY, useMediaQuery, WIDE_QUERY } from './useMediaQuery';
import { useFitsWindow } from './useFitsWindow';
import css from './Builder.module.css';
import { AbilitiesPanel } from './AbilitiesPanel';
import { ConditionsPanel } from './ConditionsPanel';
import { ItemSlots } from './ItemSlots';
import { BreakdownPanel, ResultsBar, ResultsBoundary, ResultsPanel, ResultsSheetBody } from './Results';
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
// The Best build tab (and @dbm/optimiser) load only when the tab is first opened; the search runs in its own worker.
const OptimiserPanel = lazyWithRetry(() => import('../optimiser/OptimiserPanel'), {
  message: "Couldn't load the optimiser.",
  loading: 'Loading the optimiser…',
});
// The Lane tab loads only when first opened, like Best build; the recommender (@dbm/optimiser) runs in its own worker.
const LanePanel = lazyWithRetry(() => import('../lane/LanePanel'), {
  message: "Couldn't load the lane tab.",
  loading: 'Loading the lane tab…',
});
const Charts = lazy(() => import('./Charts').then((m) => ({ default: m.Charts })));

type View = 'build' | 'community' | 'best' | 'lane';
const VIEWS = [
  { id: 'build', label: 'Build' },
  { id: 'community', label: 'Community' },
  { id: 'best', label: 'Best build' },
  { id: 'lane', label: 'Lane' },
] as const;
const TABS_ID = 'view';

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Builder({ app, dispatch, notice }: { app: AppState; dispatch: (a: AppAction) => void; notice?: ReactNode }) {
  const build = app.left;
  const { heroByKey } = useData();
  const [tab, setTab] = useState<View>('build');
  // Once opened, the Best build tab stays mounted (hidden) so a search and its result survive a tab switch.
  const [bestOpened, setBestOpened] = useState(false);
  useEffect(() => {
    if (tab === 'best') setBestOpened(true);
  }, [tab]);
  // The Lane tab likewise stays mounted once opened.
  const [laneOpened, setLaneOpened] = useState(false);
  useEffect(() => {
    if (tab === 'lane') setLaneOpened(true);
  }, [tab]);
  const wide = useMediaQuery(WIDE_QUERY);
  // Below 768 px the results column becomes a sticky bar that opens the results sheet.
  const phone = !useMediaQuery(TWO_COLUMN_QUERY);
  const [shopOpen, setShopOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Widening the window puts the shop back in its column; don't reopen the drawer if it narrows again. Same for the sheet.
  useEffect(() => {
    if (wide) setShopOpen(false);
  }, [wide]);
  useEffect(() => {
    if (!phone) setSheetOpen(false);
  }, [phone]);
  const hero = build.heroKey ? heroByKey.get(build.heroKey) : undefined;
  const d = (action: BuildAction) => dispatch({ type: 'build', side: 'left', action });
  // Memoised: the same build must give the same draft object, or the report's debounce restarts on every render.
  const draft = useMemo(() => toDraft(build), [build]);
  const report = useReport(draft);
  const ehp = useEhp(draft);
  const ok = report.status === 'ok' ? report.report : null;
  const share = <ShareButton app={app} />;

  // The results column is always sticky, bottom-anchored when taller than the window (useFitsWindow sets its top);
  // it never scrolls on its own, so its tooltips stay unclipped.
  const resultsRef = useRef<HTMLDivElement>(null);
  const fits = useFitsWindow(resultsRef, !phone);

  // "Show all" in the top sources: go to the full breakdown. From the sheet, close it first; the jump happens once the
  // sheet has handed focus back, so the breakdown heading keeps it.
  const breakdownId = useId();
  const pendingJump = useRef(false);
  const jumpToBreakdown = useCallback(() => {
    const heading = document.getElementById(breakdownId);
    if (!heading) return;
    heading.closest('section')?.scrollIntoView?.({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    heading.focus({ preventScroll: true });
  }, [breakdownId]);
  useEffect(() => {
    if (sheetOpen || !pendingJump.current) return;
    pendingJump.current = false;
    jumpToBreakdown();
  }, [sheetOpen, jumpToBreakdown]);
  const showAll = () => {
    if (sheetOpen) {
      pendingJump.current = true;
      setSheetOpen(false);
    } else {
      jumpToBreakdown();
    }
  };

  // "Open" on the Community or Best build tab hides the panel holding the button, so focus would drop to <body>: hand it to
  // the Build tab once that tab is showing (final review 7).
  const focusBuildTab = useRef(false);
  const openInBuild = useCallback(() => {
    focusBuildTab.current = true;
    setTab('build');
  }, []);
  useEffect(() => {
    if (tab !== 'build' || !focusBuildTab.current) return;
    focusBuildTab.current = false;
    document.getElementById(tabId(TABS_ID, 'build'))?.focus();
  }, [tab]);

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
          <CommunityPanel heroId={hero.id} left={build} dispatch={dispatch} onOpened={openInBuild} />
        </TabPanel>
        <TabPanel idBase={TABS_ID} id="best" active={tab === 'best'} mount="always">
          {bestOpened || tab === 'best' ? (
            <OptimiserPanel
              key={hero.key}
              hero={hero}
              left={build}
              opt={app.opt ?? DEFAULT_OPT}
              onOptChange={(opt) => dispatch({ type: 'setOpt', opt })}
              onOpen={(state) => {
                dispatch({ type: 'build', side: 'left', action: { type: 'load', state } });
                openInBuild();
              }}
            />
          ) : null}
        </TabPanel>
        <TabPanel idBase={TABS_ID} id="lane" active={tab === 'lane'} mount="always">
          {laneOpened || tab === 'lane' ? (
            <LanePanel
              key={hero.key}
              hero={hero}
              left={build}
              lane={app.lane ?? DEFAULT_LANE}
              opt={app.opt}
              onLaneChange={(lane) => dispatch({ type: 'setLane', lane })}
              onOpen={(state) => {
                dispatch({ type: 'build', side: 'left', action: { type: 'load', state } });
                openInBuild();
              }}
            />
          ) : null}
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
            {phone ? null : (
              <div ref={resultsRef} className={css.resultsCol} data-testid="results-column" data-fits={fits ? 'true' : 'false'}>
                <ResultsBoundary shareLink={share} resetKey={report}>
                  <ResultsPanel state={report} shareLink={share} ehp={ehp} onShowAll={showAll} />
                </ResultsBoundary>
              </div>
            )}
          </div>
          {wide ? null : (
            <Drawer open={shopOpen} onClose={() => setShopOpen(false)} title="Shop" keepMounted>
              <Shop build={build} dispatch={d} variant="bare" stickyControls />
            </Drawer>
          )}
          {/* The full breakdown and the charts sit under the columns, full width. */}
          {ok ? (
            <div className={css.below}>
              <ResultsBoundary shareLink={share} resetKey={report}>
                <BreakdownPanel report={ok} headingId={breakdownId} />
              </ResultsBoundary>
              {draft ? (
                <ResultsBoundary shareLink={share} resetKey={report}>
                  <Suspense fallback={<p className={s.muted}>Loading charts&hellip;</p>}>
                    <Charts draft={draft} report={ok} />
                  </Suspense>
                </ResultsBoundary>
              ) : null}
            </div>
          ) : null}
          {phone ? (
            <>
              <ResultsBar state={report} open={sheetOpen} onOpen={() => setSheetOpen(true)} />
              <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="Results">
                <ResultsBoundary shareLink={share} resetKey={report}>
                  <ResultsSheetBody state={report} shareLink={share} ehp={ehp} onShowAll={showAll} />
                </ResultsBoundary>
              </Sheet>
            </>
          ) : null}
        </TabPanel>
      </div>
    </>
  );
}
