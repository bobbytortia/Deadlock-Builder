import { Component, lazy, Suspense, useState, type ComponentType, type ReactNode } from 'react';
import s from '../styles/ui.module.css';

class ChunkBoundary extends Component<{ children: ReactNode; fallback: (reset: () => void) => ReactNode; onReset: () => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (this.state.failed) {
      return this.props.fallback(() => {
        this.props.onReset();
        this.setState({ failed: false });
      });
    }
    return this.props.children;
  }
}

/**
 * `React.lazy` with a recoverable failure: when the dynamic import rejects (offline, stale deploy), an error boundary
 * shows `message` and a Retry button that re-creates the lazy component so the import is attempted again.
 */
export function lazyWithRetry<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
  opts: { message: string; loading: string },
): ComponentType<P> {
  let Lazy = lazy(load);
  return function LazyWithRetry(props: P) {
    const [attempt, setAttempt] = useState(0);
    return (
      <ChunkBoundary
        key={attempt}
        onReset={() => {
          Lazy = lazy(load);
          setAttempt((n) => n + 1);
        }}
        fallback={(reset) => (
          <p className={s.muted} role="alert">
            {opts.message}{' '}
            <button className={`${s.btn} ${s.btnGhost} ${s.small}`} onClick={reset}>
              Retry
            </button>
          </p>
        )}
      >
        <Suspense fallback={<p className={s.muted}>{opts.loading}</p>}>
          <Lazy {...props} />
        </Suspense>
      </ChunkBoundary>
    );
  };
}
