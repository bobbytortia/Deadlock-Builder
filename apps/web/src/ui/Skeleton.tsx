import type { CSSProperties } from 'react';
import { cx } from './cx';
import css from './Skeleton.module.css';

interface SkeletonProps {
  width?: number | string;
  height?: number | string;
  /** Several text-like bars. */
  lines?: number;
  round?: boolean;
  className?: string;
}

/** Loading placeholder. Hidden from assistive tech: pair it with a text status for screen readers. */
export function Skeleton({ width = '100%', height = 14, lines = 1, round = false, className }: SkeletonProps) {
  const style: CSSProperties = { width, height };
  if (lines <= 1) {
    return <span aria-hidden="true" data-skeleton="" className={cx(css.bar, round && css.round, className)} style={style} />;
  }
  return (
    <span aria-hidden="true" data-skeleton="" className={cx(css.stack, className)} style={{ width }}>
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className={css.bar} style={{ height, width: i === lines - 1 ? '60%' : '100%' }} />
      ))}
    </span>
  );
}
