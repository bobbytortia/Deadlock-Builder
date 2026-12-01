import { useEffect, useState } from 'react';
import { ASSUMPTIONS } from '../assumptions';
import s from '../styles/ui.module.css';

export function AssumptionsModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className={s.modalBack} onClick={onClose}>
      <div className={s.modal} role="dialog" aria-modal="true" aria-label="Approximate numbers explained" onClick={(e) => e.stopPropagation()}>
        <div className={s.row}>
          <h2 className={s.grow}>Approximate numbers explained</h2>
          <button className={s.btn} onClick={onClose} autoFocus>Close</button>
        </div>
        <p className={s.muted}>
          Where the wiki is unclear or silent, the calculator makes an explicit assumption. Numbers that depend on one carry an
          &ldquo;approximate&rdquo; badge.
        </p>
        <dl>
          {ASSUMPTIONS.map((a) => (
            <div key={a.id}>
              <dt>{a.id}:{a.title ? ` ${a.title}` : ''}</dt>
              <dd>{a.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export function Footer({ gameUpdate }: { gameUpdate: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <footer className={s.footer}>
      Data from <a href="https://deadlock.wiki" target="_blank" rel="noreferrer">The Deadlock Wiki</a> under{' '}
      <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noreferrer">CC BY-NC-SA 4.0</a>.
      {' '}Community builds and win rates from deadlock-api.com (in-game build browser and match data).
      {gameUpdate ? <> Game update {gameUpdate}</> : null} &middot; Images &copy; Valve, via <a href="https://deadlock-api.com" target="_blank" rel="noreferrer">deadlock-api.com</a>. Unofficial fan project &mdash; not
      affiliated with Valve. &middot;{' '}
      <button className={`${s.btn} ${s.btnGhost} ${s.small}`} onClick={() => setOpen(true)}>approximate numbers explained</button>
      {open ? <AssumptionsModal onClose={() => setOpen(false)} /> : null}
    </footer>
  );
}
