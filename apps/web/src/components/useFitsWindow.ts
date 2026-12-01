import { useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';

/** Used when the design tokens can't be read (no stylesheet); must match styles/tokens.css (a test checks). */
export const STICKY_FALLBACK = { topBar: 56, gap: 12, margin: 24 } as const;

function tokenPx(style: CSSStyleDeclaration, name: string, fallback: number): number {
  const v = parseFloat(style.getPropertyValue(name));
  return Number.isFinite(v) ? v : fallback;
}

/**
 * Bottom-anchored sticky for a column that must never be its own scroll box.
 * Writes `--results-top` on the element: `min(top bar + gap, window height − element height − margin)`, with the gap
 * (`--space-3`) and margin (`--space-5`) read from the tokens. A column that fits sticks under the top bar as usual; a
 * taller one scrolls with the page until its bottom is in view, then sticks there, so every part of it stays reachable.
 * Re-measured on resize and whenever the element's size changes. Returns whether it fits (for `data-fits`).
 */
export function useFitsWindow(ref: RefObject<HTMLElement | null>, enabled = true): boolean {
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    const check = () => {
      const root = getComputedStyle(document.documentElement);
      const topBar = tokenPx(root, '--topbar-h', STICKY_FALLBACK.topBar);
      const gap = tokenPx(root, '--space-3', STICKY_FALLBACK.gap);
      const margin = tokenPx(root, '--space-5', STICKY_FALLBACK.margin);
      const under = topBar + gap;
      const top = Math.min(under, window.innerHeight - el.offsetHeight - margin);
      el.style.setProperty('--results-top', `${Math.round(top)}px`);
      setFits(top === under);
    };
    check();
    window.addEventListener('resize', check);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(check) : null;
    observer?.observe(el);
    return () => {
      window.removeEventListener('resize', check);
      observer?.disconnect();
      el.style.removeProperty('--results-top');
    };
  }, [ref, enabled]);
  return fits;
}
