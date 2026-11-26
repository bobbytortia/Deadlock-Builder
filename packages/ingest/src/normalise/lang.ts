/** `Data:Lang en.json` lookup: DescKey → English text. */
import { fail } from '../errors.ts';

export type Lang = ((key: string | null | undefined) => string | null) & { size: number };

/**
 * The page's exact shape was not available when this was written (offline), so this accepts either a flat
 * `{key: "text"}` object or nested objects (leaf keys are indexed). Keys are matched without a leading `#`
 * and case-insensitively. An empty or non-object page fails loudly.
 */
export function buildLang(raw: unknown): Lang {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return fail('Data:Lang en.json is not an object');
  const exact = new Map<string, string>();
  const lower = new Map<string, string>();
  const walk = (o: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'string') {
        exact.set(k, v);
        lower.set(k.toLowerCase(), v);
      } else if (typeof v === 'object' && v !== null && !Array.isArray(v)) walk(v as Record<string, unknown>);
    }
  };
  walk(raw as Record<string, unknown>);
  if (exact.size === 0) fail('Data:Lang en.json contains no strings');
  const fn = (key: string | null | undefined): string | null => {
    if (!key) return null;
    const k = key.replace(/^#/, '');
    return exact.get(k) ?? lower.get(k.toLowerCase()) ?? null;
  };
  return Object.assign(fn, { size: exact.size });
}

/** Used when `Data:Lang en.json` is unavailable: every description stays null. */
export const emptyLang: Lang = Object.assign((): string | null => null, { size: 0 });
