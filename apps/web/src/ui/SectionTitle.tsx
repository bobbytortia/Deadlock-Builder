import type { ReactNode } from 'react';
import { cx } from './cx';
import css from './Deco.module.css';

interface SectionTitleProps {
  children: ReactNode;
  as?: 'h1' | 'h2' | 'h3';
  /** Small muted line above the title. */
  eyebrow?: ReactNode;
  id?: string;
  className?: string;
}

/** Display heading: a diamond, the title, then a double hairline running to the edge. */
export function SectionTitle({ children, as: H = 'h2', eyebrow, id, className }: SectionTitleProps) {
  return (
    <div className={cx(css.section, className)}>
      {eyebrow ? <span className={css.eyebrow}>{eyebrow}</span> : null}
      <div className={css.sectionRow}>
        <span className={css.diamond} aria-hidden="true" />
        <H id={id} className={css.sectionTitle}>{children}</H>
        <span className={css.rule} aria-hidden="true" />
      </div>
    </div>
  );
}
