import { useEffect, useId, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cx } from './cx';
import { IconButton } from './Button';
import css from './Overlay.module.css';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface OverlayProps {
  open: boolean;
  onClose: () => void;
  /** Dialog title, shown in the header and used as its accessible name. */
  title: string;
  children?: ReactNode;
  /** Keep the content mounted (hidden) while closed, so its state survives. */
  keepMounted?: boolean;
  className?: string;
}

/**
 * Modal panel shared by Drawer and Sheet: role=dialog, Escape and backdrop close, focus moves in on open,
 * Tab is kept inside, and focus returns to the opener on close.
 */
export function Overlay({ open, onClose, title, children, keepMounted = false, className, placement }: OverlayProps & { placement: 'left' | 'right' | 'bottom' }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const el = panel.current;
    (el?.querySelector<HTMLElement>(FOCUSABLE) ?? el)?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [open]);

  if (!open && !keepMounted) return null;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onCloseRef.current();
      return;
    }
    if (e.key !== 'Tab' || !panel.current) return;
    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div className={cx(css.root, css[placement])} hidden={!open}>
      <div className={css.backdrop} onClick={() => onCloseRef.current()} data-testid="overlay-backdrop" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx(css.panel, className)}
        onKeyDown={onKeyDown}
      >
        {placement === 'bottom' ? <span className={css.grip} aria-hidden="true" /> : null}
        <div className={css.head}>
          <h2 id={titleId} className={css.title}>{title}</h2>
          <IconButton label="Close" onClick={() => onCloseRef.current()}>&times;</IconButton>
        </div>
        <div className={css.body}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}
