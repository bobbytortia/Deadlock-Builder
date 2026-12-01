import type { ReactNode } from 'react';
import { Tip } from '../components/Tip';

interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  /** Which edge the box lines up with. */
  align?: 'left' | 'right';
  /** Make the trigger focusable. Turn off when the child is already a button or link. */
  focusable?: boolean;
  className?: string;
}

/** Hover/focus tooltip; the design-system name for the existing Tip (content stays in the DOM for screen readers). */
export function Tooltip({ content, children, align = 'left', focusable = true, className }: TooltipProps) {
  return (
    <Tip content={content} align={align} focusable={focusable} className={className}>
      {children}
    </Tip>
  );
}
