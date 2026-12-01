import { useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';

/** Space a sticky column keeps: its offset under the top bar (12 px) plus a 24 px margin below it. */
const STICKY_GAP = 12 + 24;

/**
 * Whether the element fits in the window under the sticky top bar. A sticky column taller than the window would hide its
 * bottom until the page ends, so callers drop the stickiness when this is false (the column then scrolls with the page
 * and never needs its own scroll box). Re-measured on resize and whenever the element's size changes.
 */
export function useFitsWindow(ref: RefObject<HTMLElement | null>, enabled = true): boolean {
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    const check = () => {
      const topBar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) || 56;
      setFits(el.offsetHeight + topBar + STICKY_GAP <= window.innerHeight);
    };
    check();
    window.addEventListener('resize', check);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(check) : null;
    observer?.observe(el);
    return () => {
      window.removeEventListener('resize', check);
      observer?.disconnect();
    };
  }, [ref, enabled]);
  return fits;
}
