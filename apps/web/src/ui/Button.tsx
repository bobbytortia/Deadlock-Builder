import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from './cx';
import css from './Button.module.css';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'ghost' | 'default';
  size?: 'sm' | 'md';
  /** Leading glyph or icon, hidden from assistive tech. */
  icon?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({ variant = 'default', size = 'md', icon, className, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} className={cx(css.button, css[variant], css[size], className)} {...rest}>
      {icon ? <span className={css.icon} aria-hidden="true">{icon}</span> : null}
      {children}
    </button>
  );
}

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** Required: the accessible name (also the hover title). */
  label: string;
  variant?: 'ghost' | 'default';
  size?: 'sm' | 'md';
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({ label, variant = 'ghost', size = 'md', className, children, type = 'button', title, ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={title ?? label}
      className={cx(css.button, css.iconButton, css[variant], css[size], className)}
      {...rest}
    >
      <span aria-hidden="true" className={css.iconGlyph}>{children}</span>
    </button>
  );
}
