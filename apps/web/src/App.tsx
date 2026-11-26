import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Dataset } from '@dbm/schema';
import { Builder } from './components/Builder';
import { Compare } from './components/Compare';
import { Footer } from './components/Footer';
import { HeroPicker } from './components/HeroPicker';
import { ToastProvider, useToast } from './components/toast';
import { DatasetProvider, indexDataset, loadDataset } from './data/dataset';
import type { DatasetIndex } from './data/dataset';
import { appReducer, initialApp } from './state/build';
import type { AppState } from './state/build';
import { encodeHash, parseHash } from './state/share';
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
        <main className={s.main}>
          {load.status === 'loading' ? <p className={s.muted}>Loading data&hellip;</p> : null}
          {load.status === 'error' ? (
            <div className={s.errorScreen} role="alert">
              <h1>The data could not be loaded</h1>
              <p className={s.muted}>{load.message}</p>
              <p>Try reloading the page. If it keeps happening, the data file may be out of date.</p>
            </div>
          ) : null}
          {idx ? (
            <DatasetProvider value={idx}>
              <Loaded idx={idx} />
            </DatasetProvider>
          ) : null}
        </main>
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

  // Apply a hash from the URL: on first load and when the user edits it by hand.
  const applyHash = (hash: string) => {
    const r = parseHash(idx, hash);
    if (r.kind === 'ok') {
      dispatch({ type: 'replace', state: r.state });
      setNotice(r.droppedItems > 0 ? `${r.droppedItems} item${r.droppedItems > 1 ? 's' : ''} from this link no longer exist${r.droppedItems > 1 ? '' : 's'}.` : null);
    } else if (r.kind === 'error') {
      toast(r.message);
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

  return (
    <>
      {notice ? (
        <div className={s.notice} role="status">
          <span>{notice}</span>
          <button className={s.btn} onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      ) : null}
      {app.mode === 'compare' ? (
        <Compare app={app} dispatch={dispatch} />
      ) : app.left.heroKey ? (
        <Builder app={app} dispatch={dispatch} />
      ) : (
        <HeroPicker onPick={(heroKey) => dispatch({ type: 'build', side: 'left', action: { type: 'selectHero', heroKey } })} />
      )}
    </>
  );
}

export type { AppState };
