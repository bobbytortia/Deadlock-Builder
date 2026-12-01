import { useCallback, useSyncExternalStore } from 'react';

const hasMatchMedia = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

/**
 * Whether a CSS media query matches, kept in sync as the window resizes.
 * Without matchMedia (very old browsers, jsdom) it returns `fallback`.
 */
export function useMediaQuery(query: string, fallback = true): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!hasMatchMedia()) return () => {};
      const mql = window.matchMedia(query);
      // Safari < 14 only has the old listener API.
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onChange);
        return () => mql.removeEventListener('change', onChange);
      }
      mql.addListener(onChange);
      return () => mql.removeListener(onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => (hasMatchMedia() ? window.matchMedia(query).matches : fallback),
    () => fallback,
  );
}

/** The three-column build layout starts here (docs/specs/ui-overhaul.md §4). */
export const WIDE_QUERY = '(min-width: 1200px)';
/** Build and results side by side from here; below it the results are a bottom bar and sheet. */
export const TWO_COLUMN_QUERY = '(min-width: 768px)';
