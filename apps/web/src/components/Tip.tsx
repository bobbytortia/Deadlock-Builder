import { useId } from 'react';
import type { ReactNode } from 'react';
import s from '../styles/ui.module.css';

/** Hover or focus tooltip. The content is always in the DOM (hidden by CSS) so screen readers can read it. */
export function Tip({ children, content, align = 'left', focusable = true, className }: {
  children: ReactNode;
  content: ReactNode;
  align?: 'left' | 'right';
  focusable?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <span className={`${s.tipWrap} ${align === 'right' ? s.tipRight : ''} ${className ?? ''}`}>
      <span tabIndex={focusable ? 0 : undefined} aria-describedby={id} style={{ display: 'contents' }}>
        {children}
      </span>
      <span role="tooltip" id={id} className={s.tipBox}>
        {content}
      </span>
    </span>
  );
}
