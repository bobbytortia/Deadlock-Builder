import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Dataset } from '@dbm/schema';
import { Builder } from './components/Builder';
import { Compare } from './components/Compare';
import { Footer } from './components/Footer';
import { HomeBanner } from './components/HomeBanner';
import { HomeStage } from './components/HomeSkyline';
import { HeroPicker } from './components/HeroPicker';
import { ShareButton } from './components/ShareButton';
import { ToastProvider, useToast } from './components/toast';
import { DatasetProvider, indexDataset, loadDataset } from './data/dataset';
import type { DatasetIndex } from './data/dataset';
import { appReducer, initialApp } from './state/build';
import type { AppState } from './state/build';
import { encodeHash, parseHash } from './state/share';
import { TopBar } from './shell/TopBar';
import shell from './shell/Shell.module.css';
import { Button } from './ui/Button';
import s from './styles/ui.module.css';

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; dataset: Dataset };

export function App() {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    loadDataset().then(
      (dataset) => live && setLoad({ status: 'ready', dataset }),
      (e) => live && setLoad({ status: 'error', message: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, []);
  return <AppShell load={load} />;
}

export function AppShell({ load }: { load: Load }) {
  const idx = useMemo(() => (load.status === 'ready' ? indexDataset(load.dataset) : null), [load]);
  return (
    <ToastProvider>
      <div className={s.app}>
        {idx ? (
          <DatasetProvider value={idx}>
            <Loaded idx={idx} />
          </DatasetProvider>
        ) : (
          <>
            <TopBar />
            <main className={s.main}>
              <div className={shell.container}>
                {load.status === 'loading' ? <p className={s.muted}>Loading data&hellip;</p> : null}
                {load.status === 'error' ? (
                  <div className={s.errorScreen} role="alert">
                    <h1>The data could not be loaded</h1>
                    <p className={s.muted}>{load.message}</p>
                    <p>Try reloading the page. If it keeps happening, the data file may be out of date.</p>
                  </div>
                ) : null}
              </div>
            </main>
          </>
        )}
        <Footer gameUpdate={idx ? idx.dataset.meta.gameUpdate : null} />
      </div>
    </ToastProvider>
  );
}

function Loaded({ idx }: { idx: DatasetIndex }) {
  const toast = useToast();
  const [notice, setNotice] = useState<string | null>(null);
  const [app, dispatch] = useReducer(appReducer, undefined, initialApp);
  const lastHash = useRef<string>('');
  /** The hero a link just loaded (undefined: none pending), so that change doesn't scroll. */
  const heroFromHash = useRef<string | null | undefined>(undefined);

  // Apply a hash from the URL: on first load and when the user edits it by hand.
  const applyHash = (hash: string) => {
    const r = parseHash(idx, hash);
    if (r.kind === 'ok') {
      heroFromHash.current = r.state.left.heroKey;
      dispatch({ type: 'replace', state: r.state });
      setNotice(r.droppedItems > 0 ? `${r.droppedItems} item${r.droppedItems > 1 ? 's' : ''} from this link no longer exist${r.droppedItems > 1 ? '' : 's'}.` : null);
    } else if (r.kind === 'error') {
      heroFromHash.current = null;
      toast(r.message);
      dispatch({ type: 'replace', state: initialApp() });
    } else {
      // An empty hash (Forward to the bare address, or cleared by hand) is the home page.
      heroFromHash.current = null;
      setNotice(null);
      dispatch({ type: 'replace', state: initialApp() });
    }
  };
  useEffect(() => {
    applyHash(location.hash);
    lastHash.current = location.hash;
    const onHash = () => {
      if (location.hash !== lastHash.current) {
        lastHash.current = location.hash;
        applyHash(location.hash);
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);

  // A new hero is a new page: start it at the top, not at the picker's scroll position. Instant, never smooth (a page
  // change, and it respects reduced motion). Builds loaded from a link keep the browser's own scroll handling.
  const heroKey = app.left.heroKey;
  const mode = app.mode;
  const shownHero = useRef(heroKey);
  useEffect(() => {
    if (shownHero.current === heroKey) return; // first mount (and React's dev double-run)
    shownHero.current = heroKey;
    const fromLink = heroFromHash.current === heroKey;
    heroFromHash.current = undefined;
    if (fromLink || mode !== 'build') return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heroKey]);

  // Keep the URL in sync, debounced, without adding history entries.
  useEffect(() => {
    const t = setTimeout(() => {
      const hash = encodeHash(idx, app);
      if (hash === location.hash || (hash === '' && location.hash === '')) return;
      lastHash.current = hash;
      history.replaceState(null, '', hash || location.pathname + location.search);
    }, 300);
    return () => clearTimeout(t);
  }, [idx, app]);

  const goHome = () => {
    if (app.mode === 'build' && !app.left.heroKey) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      return;
    }
    // Flush the current state first so Back returns to it, then push the bare address as a new entry.
    const hash = encodeHash(idx, app);
    if (hash) history.replaceState(null, '', hash);
    history.pushState(null, '', location.pathname + location.search);
    lastHash.current = '';
    setNotice(null);
    dispatch({ type: 'replace', state: initialApp() });
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  };

  const noticeBar = notice ? (
    <div className={s.notice} role="status">
      <span>{notice}</span>
      <Button size="sm" onClick={() => setNotice(null)}>Dismiss</Button>
    </div>
  ) : null;
  const hero = app.mode === 'build' && app.left.heroKey ? idx.heroByKey.get(app.left.heroKey) : undefined;
  const selectLeft = (heroKey: string | null) => dispatch({ type: 'build', side: 'left', action: { type: 'selectHero', heroKey } });

  return (
    <>
      <TopBar
        hero={hero}
        onChangeHero={() => selectLeft(null)}
        onHome={goHome}
        actions={
          hero ? (
            <>
              <ShareButton app={app} size="sm" />
              <Button size="sm" onClick={() => dispatch({ type: 'enterCompare' })}>Compare</Button>
            </>
          ) : null
        }
      />
      <main className={s.main}>
        {app.mode === 'compare' ? (
          <div className={shell.container}>
            {noticeBar}
            <Compare app={app} dispatch={dispatch} />
          </div>
        ) : app.left.heroKey ? (
          <Builder app={app} dispatch={dispatch} notice={noticeBar} />
        ) : (
          <HomeStage below={<HeroPicker onPick={(heroKey) => selectLeft(heroKey)} />}>
            {noticeBar}
            <HomeBanner />
          </HomeStage>
        )}
      </main>
    </>
  );
}

export type { AppState };
