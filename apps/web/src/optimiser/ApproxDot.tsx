import { ApproxDetails } from '../ui/Badge';
import { Tooltip } from '../ui/Tooltip';
import css from './OptimiserPanel.module.css';

/** The amber "approximate" dot of a StatCard, for numbers shown inline; its tooltip lists the assumption ids. */
export function ApproxDot({ assumptions, align = 'right' }: { assumptions: readonly string[]; align?: 'left' | 'right' }) {
  return (
    <Tooltip content={<ApproxDetails assumptions={assumptions} />} align={align}>
      <span className={css.dot} role="img" aria-label="approximate" />
    </Tooltip>
  );
}
