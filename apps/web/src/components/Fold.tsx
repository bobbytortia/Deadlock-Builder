import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Panel } from '../ui/Panel';
import css from './Fold.module.css';

interface FoldProps {
  /** Heading text; also the region's accessible name. */
  title: string;
  /** Short summary shown beside the title, open or closed. */
  meta?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}

/**
 * A collapsible panel (the APG disclosure pattern): the heading is a button with aria-expanded, and the body stays
 * mounted while closed so inputs keep their state.
 */
export function Fold({ title, meta, defaultOpen = true, children }: FoldProps) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  return (
    <Panel label={title} className={css.fold}>
      <h2 className={css.heading}>
        <button
          type="button"
          className={css.toggle}
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((o) => !o)}
        >
          <span className={css.chevron} aria-hidden="true" />
          <span className={css.title}>{title}</span>
          {meta !== undefined && meta !== null ? <span className={css.meta}>{meta}</span> : null}
        </button>
      </h2>
      <div id={bodyId} className={css.body} hidden={!open}>
        {children}
      </div>
    </Panel>
  );
}
