import type { ReactNode } from 'react';
import { fmt, fmtSigned } from '../format';
import { ApproxDetails } from './Badge';
import { cx } from './cx';
import { Tooltip } from './Tooltip';
import css from './StatCard.module.css';

interface StatCardProps {
  label: string;
  /** A number (formatted with `format`) or ready-made text. null shows an em dash. */
  value: number | string | null | undefined;
  format?: (n: number) => string;
  /** Unit after the value, e.g. "%". */
  unit?: string;
  /** Change to show next to the value; null or 0 hides it. Pair with useTransientDelta. */
  delta?: number | null;
  formatDelta?: (n: number) => string;
  /** Shows the amber "approximate" dot; its tooltip lists the assumption ids. */
  approximate?: boolean;
  assumptions?: readonly string[];
  status?: string;
  /** Headline cards get the large value and corner brackets. */
  size?: 'md' | 'lg';
  /** Small muted line under the value. */
  hint?: ReactNode;
  className?: string;
  'data-testid'?: string;
}

/** A labelled big number. The label and value are direct children, so `label.parentElement` is the whole card. */
export function StatCard({
  label,
  value,
  format = (n) => fmt(n),
  unit,
  delta,
  formatDelta = (n) => fmtSigned(n, Math.abs(n) >= 100 ? 0 : 1),
  approximate = false,
  assumptions,
  status,
  size = 'md',
  hint,
  className,
  'data-testid': testId,
}: StatCardProps) {
  const text = typeof value === 'number' ? format(value) : value ?? '—';
  const showDelta = delta !== null && delta !== undefined && delta !== 0 && Number.isFinite(delta);
  return (
    <div className={cx(css.card, css[size], className)} data-testid={testId}>
      <span className={css.label}>{label}</span>
      <span className={css.valueRow}>
        <span key={text} className={css.value}>
          {text}
          {unit && text !== '—' ? <span className={css.unit}>{unit}</span> : null}
        </span>
        {showDelta ? (
          <span className={cx(css.delta, delta > 0 ? css.up : css.down)} data-testid="stat-delta">
            {formatDelta(delta)} <span aria-hidden="true">{delta > 0 ? '▲' : '▼'}</span>
          </span>
        ) : null}
      </span>
      {hint ? <span className={css.hint}>{hint}</span> : null}
      {approximate ? (
        <span className={css.approx}>
          <Tooltip content={<ApproxDetails assumptions={assumptions} status={status} />} align="right">
            <span className={css.dot} role="img" aria-label="approximate" />
          </Tooltip>
        </span>
      ) : null}
    </div>
  );
}
