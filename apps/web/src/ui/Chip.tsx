import type { ReactNode } from 'react';
import { cx } from './cx';
import type { Tone } from './cx';
import css from './Chip.module.css';
import tones from './tone.module.css';

interface ChipProps {
  tone?: Tone;
  /** With onClick the chip is a toggle button and `selected` sets aria-pressed. */
  onClick?: () => void;
  selected?: boolean;
  disabled?: boolean;
  title?: string;
  className?: string;
  children: ReactNode;
}

export function Chip({ tone = 'neutral', onClick, selected, disabled, title, className, children }: ChipProps) {
  const cls = cx(css.chip, tones[tone], selected && css.selected, onClick && css.interactive, className);
  if (onClick) {
    return (
      <button type="button" className={cls} aria-pressed={selected ?? false} disabled={disabled} title={title} onClick={onClick}>
        {children}
      </button>
    );
  }
  return <span className={cls} title={title}>{children}</span>;
}
