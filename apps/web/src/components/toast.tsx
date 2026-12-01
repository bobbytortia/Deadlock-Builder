import { createContext, useCallback, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import s from '../styles/ui.module.css';

type Push = (message: string) => void;
const Ctx = createContext<Push>(() => {});
const AnnounceCtx = createContext<Push>(() => {});
export const useToast = () => useContext(Ctx);
/** Says something to screen readers only, through the app's single visually hidden status region. */
export const useAnnounce = () => useContext(AnnounceCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Array<{ id: number; message: string }>>([]);
  const [said, setSaid] = useState<{ n: number; message: string } | null>(null);
  const push = useCallback<Push>((message) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);
  const announce = useCallback<Push>((message) => {
    setSaid((p) => ({ n: (p?.n ?? 0) + 1, message }));
  }, []);
  return (
    <Ctx.Provider value={push}>
      <AnnounceCtx.Provider value={announce}>
        {children}
        <div className={s.toasts} role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={s.toast}>
              {t.message}
            </div>
          ))}
        </div>
        {/* A fresh node per announcement, so the same words are read again when the action is repeated. */}
        <div className={s.srOnly} role="status" aria-live="polite" data-testid="announcer">
          {said ? <span key={said.n}>{said.message}</span> : null}
        </div>
      </AnnounceCtx.Provider>
    </Ctx.Provider>
  );
}
