import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';
import css from './Panel.module.css';

interface PanelProps extends HTMLAttributes<HTMLElement> {
  /** `section` gets a region role when it has a label. */
  as?: 'section' | 'div' | 'aside';
  /** Accessible name for the region. */
  label?: string;
  tone?: 'default' | 'raised';
  /** Corner brackets (art-deco), for headline panels only. */
  brackets?: boolean;
  children?: ReactNode;
}

export function Panel({ as: Tag = 'section', label, tone = 'default', brackets = false, className, children, ...rest }: PanelProps) {
  return (
    <Tag
      aria-label={label}
      className={cx(css.panel, tone === 'raised' && css.raised, brackets && css.brackets, className)}
      {...rest}
    >
      {children}
    </Tag>
  );
}

interface PanelHeaderProps {
  title: ReactNode;
  level?: 2 | 3;
  /** Small muted text after the title (counts, totals). */
  meta?: ReactNode;
  /** Controls on the right. */
  actions?: ReactNode;
  id?: string;
  /** -1 lets the heading take focus from script (a "jump to" target). */
  tabIndex?: number;
  /** Class for the heading element itself. */
  titleClassName?: string;
  className?: string;
}

/** Panel heading in display type over a double hairline. */
export function PanelHeader({ title, level = 2, meta, actions, id, tabIndex, titleClassName, className }: PanelHeaderProps) {
  const H = level === 2 ? 'h2' : 'h3';
  return (
    <div className={cx(css.header, className)}>
      <H id={id} tabIndex={tabIndex} className={cx(css.title, titleClassName)}>{title}</H>
      {meta !== undefined && meta !== null ? <span className={css.meta}>{meta}</span> : null}
      {actions ? <div className={css.actions}>{actions}</div> : null}
    </div>
  );
}
