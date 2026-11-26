/** Dataset meta: page revisions, builds, mixed-build and mechanics-drift warnings (spec §5.7). */
import { readFile } from 'node:fs/promises';
import type { DatasetMeta, WikiPageRev } from '@dbm/schema';
import { CITATIONS } from '@dbm/schema';
import { IngestError } from './errors.ts';
import { LatestUpdatePage, parseRaw } from './raw/index.ts';
import type { PageRev } from './wiki.ts';

export const DATA_PAGES = [
  'Data:HeroData.json',
  'Data:AbilityData.json',
  'Data:AbilityCards.json',
  'Data:ItemData.json',
  'Data:ItemCards.json',
  'Data:HeroReleases.json',
  'Data:SoulUnlockData.json',
  'Data:ItemInvestmentData.json',
  'Data:LatestUpdate.json',
  'Data:Lang en.json',
] as const;

/** Pages whose Deadbot builds must agree (otherwise `mixedBuilds`). */
const BUILD_PAGES = ['Data:HeroData.json', 'Data:AbilityData.json', 'Data:AbilityCards.json', 'Data:ItemData.json', 'Data:ItemCards.json'];

export const parseBuild = (comment: string): number | null => {
  const m = /Deadbot v[\d.]+-(\d+)/.exec(comment);
  return m ? Number(m[1]) : null;
};

export const citedTitles = (): string[] => Object.values(CITATIONS).map((c) => c.title);

export function toWikiPageRevs(revs: Map<string, PageRev>): WikiPageRev[] {
  return [...revs.values()].map((r) => ({
    title: r.title,
    revid: r.revid,
    timestamp: r.timestamp.replace(/Z$/, 'Z'),
    deadbotBuild: parseBuild(r.comment),
  }));
}

export function isMixedBuilds(revs: Map<string, PageRev>): { mixed: boolean; builds: Record<string, number | null> } {
  const builds: Record<string, number | null> = {};
  for (const t of BUILD_PAGES) {
    const r = revs.get(t);
    builds[t] = r ? parseBuild(r.comment) : null;
  }
  const distinct = new Set(Object.values(builds));
  return { mixed: distinct.size > 1, builds };
}

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

export function gameUpdateIso(raw: unknown): string {
  const u = parseRaw('Data:LatestUpdate.json', LatestUpdatePage, raw).latest_update;
  const mi = MONTHS.indexOf(u.month);
  if (mi < 0) throw new IngestError(`Data:LatestUpdate.json: unknown month ${u.month}`);
  return `${u.year}-${String(mi + 1).padStart(2, '0')}-${String(u.day).padStart(2, '0')}`;
}

/** Parses the revid table at the top of docs/mechanics.md: `| \`id\` | [Title](url) | 244313 | date |`. */
export function parsePinnedRevids(md: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const line of md.split('\n')) {
    const m = /^\|\s*`[a-z_]+`\s*\|\s*\[([^\]]+)\]\([^)]*\)\s*\|\s*(\d+)\s*\|/.exec(line);
    if (m) out.set(m[1] as string, Number(m[2]));
  }
  return out;
}

export async function mechanicsDrift(mechanicsPath: string, revs: Map<string, PageRev>): Promise<string[]> {
  let md: string;
  try {
    md = await readFile(mechanicsPath, 'utf8');
  } catch {
    return [`mechanics.md not found at ${mechanicsPath}: drift check skipped`];
  }
  const pinned = parsePinnedRevids(md);
  const warnings: string[] = [];
  for (const [title, was] of pinned) {
    const live = revs.get(title);
    if (live && live.revid !== was)
      warnings.push(`${title} changed since mechanics.md was pinned (${was} → ${live.revid}): architect must re-read`);
  }
  return warnings;
}

export type { DatasetMeta };
