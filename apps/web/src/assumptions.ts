/**
 * The assumption list shown in the UI. It is read from docs/assumptions.md at build time (Vite `?raw`), so the web list can't
 * drift from the doc: every table row `| A<n> | text | why | affects |` is one assumption. Rows that start with "Retired" are left out.
 */
import doc from '../../../docs/assumptions.md?raw';

export interface AssumptionInfo {
  id: string;
  /** The doc has no short titles; kept for callers that want one. Empty when the doc gives none. */
  title: string;
  text: string;
}

const clean = (s: string): string => s.replace(/\\\|/g, '|').replace(/`/g, '').trim();

/** Parse the markdown table rows of an assumptions doc. Exported for tests. */
export function parseAssumptions(md: string): AssumptionInfo[] {
  const out: AssumptionInfo[] = [];
  for (const line of md.split('\n')) {
    if (!/^\|\s*A\d+\s*\|/.test(line)) continue;
    const cells = line.split(/(?<!\\)\|/).map((c) => c.trim()); // cells[0] is the empty text before the first pipe
    const id = cells[1];
    const text = clean(cells[2] ?? '');
    if (!id || text === '' || /^retired\b/i.test(text)) continue;
    out.push({ id, title: '', text });
  }
  return out;
}

export const ASSUMPTIONS: AssumptionInfo[] = parseAssumptions(doc);

const BY_ID = new Map(ASSUMPTIONS.map((a) => [a.id, a]));

export function assumptionInfo(id: string): AssumptionInfo {
  return BY_ID.get(id) ?? { id, title: '', text: 'See docs/assumptions.md.' };
}
