/** deadlock.wiki access: revisions, raw Data pages, image info (spec §3, §4, §7). */
import { z } from 'zod';
import { OfflineCacheMissError, type HttpClient } from './http.ts';

const BASE = 'https://deadlock.wiki';
export const MAX_TITLES_PER_CALL = 50;

export interface PageRev {
  title: string;
  revid: number;
  timestamp: string;
  comment: string;
}

const RevisionsResponse = z.object({
  query: z.object({
    normalized: z.array(z.object({ from: z.string(), to: z.string() })).optional(),
    redirects: z.array(z.object({ from: z.string(), to: z.string() })).optional(),
    pages: z.array(
      z.object({
        title: z.string(),
        missing: z.boolean().optional(),
        revisions: z
          .array(z.object({ revid: z.number(), timestamp: z.string(), comment: z.string().optional() }))
          .optional(),
      }),
    ),
  }),
});

const chunk = <T>(xs: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
};

export const apiUrl = (params: Record<string, string>) =>
  `${BASE}/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...params }).toString()}`;

/**
 * Latest revision of each title. Never served from a stale cache: this is the call that decides what to download.
 * (`--offline` falls back to the stored response, because the http layer ignores age then.)
 * Returns a map keyed by the title **as requested**. Missing pages throw.
 */
export async function getRevisions(
  http: HttpClient,
  titles: string[],
  optional: ReadonlySet<string> = new Set(),
): Promise<Map<string, PageRev>> {
  const out = new Map<string, PageRev>();
  const unique = [...new Set(titles)];
  for (const group of chunk(unique, MAX_TITLES_PER_CALL)) {
    const url = apiUrl({
      action: 'query',
      prop: 'revisions',
      rvprop: 'ids|timestamp|comment',
      titles: group.join('|'),
    });
    const raw = await http.json(url, { maxAgeMs: 0 });
    const parsed = RevisionsResponse.parse(raw);
    const norm = new Map<string, string>();
    for (const n of parsed.query.normalized ?? []) norm.set(n.from, n.to);
    for (const r of parsed.query.redirects ?? []) norm.set(r.from, r.to);
    const byTitle = new Map(parsed.query.pages.map((p) => [p.title, p]));
    for (const requested of group) {
      let t = norm.get(requested) ?? requested;
      t = norm.get(t) ?? t;
      const page = byTitle.get(t);
      const rev = page?.revisions?.[0];
      if ((!page || page.missing || !rev) && optional.has(requested)) continue;
      if (!page || page.missing || !rev) throw new Error(`Wiki page missing or has no revision: ${requested}`);
      out.set(requested, { title: requested, revid: rev.revid, timestamp: rev.timestamp, comment: rev.comment ?? '' });
    }
  }
  return out;
}

const RevisionContentResponse = z.object({
  query: z.object({
    pages: z
      .array(
        z.object({
          title: z.string(),
          revisions: z
            .array(z.object({ revid: z.number(), slots: z.object({ main: z.object({ content: z.string() }) }) }))
            .optional(),
        }),
      )
      .optional(),
  }),
});

/**
 * Raw wikitext / JSON of a page at an exact revision, through the MediaWiki API (`prop=revisions&revids=…`).
 * The wiki's Cloudflare challenges revision-pinned `index.php?oldid=…&action=raw` requests from tools, while the API,
 * the interface meant for tools, serves the same content. Cached by (title, revid).
 */
export async function getRawPage(http: HttpClient, title: string, revid: number): Promise<string> {
  const url = apiUrl({ action: 'query', prop: 'revisions', revids: String(revid), rvprop: 'ids|content', rvslots: 'main' });
  let raw: unknown;
  try {
    raw = await http.json(url, { cacheKey: `apipage:${title}:${revid}` });
  } catch (e) {
    // Offline runs can still use pages cached by older ingest versions, which stored the index.php raw body.
    if (!(e instanceof OfflineCacheMissError)) throw e;
    const legacy = `${BASE}/index.php?${new URLSearchParams({ title, oldid: String(revid), action: 'raw' }).toString()}`;
    return http.text(legacy, { cacheKey: `page:${title}:${revid}` });
  }
  const parsed = RevisionContentResponse.safeParse(raw);
  const page = parsed.success ? parsed.data.query.pages?.[0] : undefined;
  const rev = page?.revisions?.[0];
  if (!page || !rev) throw new Error(`Wiki API returned no content for ${title} at revision ${revid}`);
  if (rev.revid !== revid) throw new Error(`Wiki API returned revision ${rev.revid} for ${title}, expected ${revid}`);
  if (page.title !== title) throw new Error(`Wiki API returned page ${page.title} for revision ${revid}, expected ${title}`);
  return rev.slots.main.content;
}

export interface ImageInfo {
  title: string;
  url: string;
  sha1: string;
  width: number;
  height: number;
  mime: string;
}

const ImageResponse = z.object({
  query: z.object({
    normalized: z.array(z.object({ from: z.string(), to: z.string() })).optional(),
    pages: z.array(
      z.object({
        title: z.string(),
        missing: z.boolean().optional(),
        imageinfo: z
          .array(
            z.object({
              url: z.string(),
              sha1: z.string(),
              width: z.number(),
              height: z.number(),
              mime: z.string(),
            }),
          )
          .optional(),
      }),
    ),
  }),
});

/** Image info for `File:` titles. Missing files are simply absent from the returned map. Keyed by requested title. */
export async function getImageInfo(http: HttpClient, titles: string[]): Promise<Map<string, ImageInfo>> {
  const out = new Map<string, ImageInfo>();
  const unique = [...new Set(titles)];
  for (const group of chunk(unique, MAX_TITLES_PER_CALL)) {
    const url = apiUrl({
      action: 'query',
      prop: 'imageinfo',
      iiprop: 'url|sha1|size|mime',
      titles: group.join('|'),
    });
    const raw = await http.json(url, { maxAgeMs: 24 * 3600 * 1000 });
    const parsed = ImageResponse.parse(raw);
    const norm = new Map<string, string>();
    for (const n of parsed.query.normalized ?? []) norm.set(n.from, n.to);
    const byTitle = new Map(parsed.query.pages.map((p) => [p.title, p]));
    for (const requested of group) {
      const page = byTitle.get(norm.get(requested) ?? requested);
      const info = page?.imageinfo?.[0];
      if (!page || page.missing || !info) continue;
      out.set(requested, { title: requested, ...info });
    }
  }
  return out;
}
