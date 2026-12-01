import { cx } from './cx';
import css from './Deco.module.css';

/** Ornamental separator. With a label it reads "── label ──". */
export function Divider({ ornament = 'diamond', label, className }: { ornament?: 'diamond' | 'chevron' | 'none'; label?: string; className?: string }) {
  return (
    <div role="separator" aria-label={label} className={cx(css.divider, className)}>
      <span className={css.line} aria-hidden="true" />
      {label ? (
        <span className={css.dividerLabel}>{label}</span>
      ) : ornament === 'diamond' ? (
        <span className={css.diamond} aria-hidden="true" />
      ) : ornament === 'chevron' ? (
        <span className={css.chevrons} aria-hidden="true">
          &#8250;<span className={css.diamond} />&#8249;
        </span>
      ) : null}
      <span className={css.line} aria-hidden="true" />
    </div>
  );
}
