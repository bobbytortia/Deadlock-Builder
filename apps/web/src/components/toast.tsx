import { createContext, useCallback, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import s from '../styles/ui.module.css';

type Push = (message: string) => void;
const Ctx = createContext<Push>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Array<{ id: number; message: string }>>([]);
  const push = useCallback<Push>((message) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className={s.toasts} role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={s.toast}>
            {t.message}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
