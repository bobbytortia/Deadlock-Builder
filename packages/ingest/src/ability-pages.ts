/**
 * `--ability-pages`: fetch the wiki text that documents each unmodelled ability (and, for the same heroes, each `auto`
 * ability, flagged `status: 'auto'`) for hand curation. Page text stays in .cache only; `data/ability-pages.json` is the
 * index that lets the classification helper find it again.
 *
 * Page rule. Found from the live wiki on 2026-12-02: deadlock.wiki has no standalone ability pages. An ability's title
 * is either a redirect into its hero's page (`#REDIRECT [[Seven#Lightning Ball]]`; 107 of 121) or does not exist (14),
 * and the hero page documents each ability in a `{{AbilitySection | hero_name = … | ability_num = N | notes = … }}`
 * block, where N is the ability's slot (1–4). The ability card itself (description, values, upgrades) is rendered from
 * Data:AbilityData, which the dataset already holds; the hero page adds notes (tick rates, units, interactions).
 * So, per ability, in this order:
 *  1. The ability's own page (ability name, spaces as underscores) if it exists, is not a redirect or disambiguation
 *     page and mentions the hero: `via: 'ability_page'`, `section: null`. (None today; kept so a future page is used.)
 *  2. If that title redirects, its target (one hop) if the target mentions the ability: `via: 'redirect'`.
 *  3. Otherwise the hero's page (hero name) if it mentions the ability: `via: 'hero_page'`.
 *  4. Otherwise the ability is listed in `missing` (not fatal).
 * For 2 and 3, `section` is the ability name and `abilityNum` its slot: the helper locates the text as the
 * `{{AbilitySection}}` block whose `ability_num` equals `abilityNum`.
 */
import path from 'node:path';
import { IngestError } from './errors.ts';
import { HttpClient } from './http.ts';
import type { Paths } from './pipeline.ts';
import { readJsonIfExists, toJson, writeAll } from './write.ts';
import { getRawPage, getRevisions } from './wiki.ts';

export interface AbilityPageEntry {
  key: string;
  name: string;
  heroKey: string;
  /** Wiki page title, spaces as underscores. */
  page: string;
  revid: number;
  status: 'unmodelled' | 'auto';
  /** Where on `page` the ability is documented: null for the ability's own page, else the ability name. */
  section: string | null;
  /** The ability's slot (1–4): the `ability_num` of its `{{AbilitySection}}` block on the hero page. */
  abilityNum: number;
  via: 'ability_page' | 'redirect' | 'hero_page';
}

export interface AbilityPagesResult {
  fetched: number;
  missing: string[];
}

interface DsAbility {
  key: string;
  name: string;
  heroKey: string;
  slot: number;
  modelStatus: string;
}
interface DsHero {
  key: string;
  name: string;
}

const under = (t: string) => t.replaceAll(' ', '_');
const spaced = (t: string) => t.replaceAll('_', ' ');

/** `#REDIRECT [[Target#Anchor|label]]` → target and anchor, else null. */
export function parseRedirect(text: string): { target: string; anchor: string | null } | null {
  const m = /^\s*#REDIRECT\s*\[\[([^\]#|]+)(?:#([^\]|]+))?/i.exec(text);
  if (!m) return null;
  return { target: m[1]!.trim(), anchor: m[2]?.trim() ?? null };
}

const isDisambiguation = (text: string) => /\{\{\s*(disambig|disambiguation)\b/i.test(text) || /\bmay refer to\b/i.test(text);
/** Wikitext may write `&` as `&amp;`. */
const mentions = (text: string, name: string) => {
  const t = text.toLowerCase();
  const n = name.toLowerCase();
  return t.includes(n) || t.includes(n.replaceAll('&', '&amp;'));
};

export async function runAbilityPagesOnly(
  paths: Paths,
  log: (m: string) => void,
  opts: { offline: boolean; force: boolean },
  http: HttpClient = new HttpClient({ cacheDir: paths.cacheDir, offline: opts.offline, force: opts.force, log }),
): Promise<AbilityPagesResult> {
  const datasetPath = path.join(paths.dataDir, 'dataset.json');
  const ds = (await readJsonIfExists(datasetPath)) as { abilities?: unknown; heroes?: unknown } | null;
  if (!Array.isArray(ds?.abilities) || !Array.isArray(ds?.heroes)) {
    throw new IngestError(`ability pages need an existing ${datasetPath} with heroes[] and abilities[]; run a full ingest first`);
  }
  const abilities = ds.abilities as DsAbility[];
  const heroName = new Map((ds.heroes as DsHero[]).map((h) => [h.key, h.name]));

  const unmodelled = abilities.filter((a) => a.modelStatus === 'unmodelled');
  const heroKeys = new Set(unmodelled.map((a) => a.heroKey));
  const auto = abilities.filter((a) => a.modelStatus === 'auto' && heroKeys.has(a.heroKey));
  const wanted = [
    ...unmodelled.map((a) => ({ ...a, status: 'unmodelled' as const })),
    ...auto.map((a) => ({ ...a, status: 'auto' as const })),
  ];
  for (const w of wanted) {
    if (!heroName.has(w.heroKey)) throw new IngestError(`ability ${w.key} has unknown hero ${w.heroKey}`);
  }

  // Round 1: revisions of every ability title and every hero title (all optional: absence decides the rule).
  const abilityTitles = wanted.map((w) => under(w.name));
  const heroTitles = [...heroKeys].map((k) => under(heroName.get(k)!));
  const allTitles = [...abilityTitles, ...heroTitles];
  const revs = await getRevisions(http, allTitles, new Set(allTitles));

  // Page text by spaced title, fetched once.
  const texts = new Map<string, { revid: number; text: string }>();
  const textOf = async (title: string, revid: number) => {
    const t = spaced(title);
    const hit = texts.get(t);
    if (hit && hit.revid === revid) return hit.text;
    const text = await getRawPage(http, t, revid);
    texts.set(t, { revid, text });
    return text;
  };

  const pages: AbilityPageEntry[] = [];
  const missing: string[] = [];
  const redirects: { w: (typeof wanted)[number]; target: string; anchor: string | null }[] = [];
  const heroFallback: (typeof wanted)[number][] = [];

  for (const w of wanted) {
    const hero = heroName.get(w.heroKey)!;
    const rev = revs.get(under(w.name));
    if (!rev) {
      heroFallback.push(w);
      continue;
    }
    const text = await textOf(w.name, rev.revid);
    const redirect = parseRedirect(text);
    if (redirect) {
      redirects.push({ w, ...redirect });
      continue;
    }
    if (isDisambiguation(text) || !mentions(text, hero)) {
      log(`ability page ${under(w.name)} is not ${hero}'s ability page; using the hero page (${w.key})`);
      heroFallback.push(w);
      continue;
    }
    pages.push({ key: w.key, name: w.name, heroKey: w.heroKey, page: under(w.name), revid: rev.revid, status: w.status, section: null, abilityNum: w.slot, via: 'ability_page' });
  }

  // Round 2: redirect targets (one hop).
  if (redirects.length) {
    const targets = [...new Set(redirects.map((r) => under(r.target)))].filter((t) => !revs.has(t));
    const more = targets.length ? await getRevisions(http, targets, new Set(targets)) : new Map();
    for (const r of redirects) {
      const t = under(r.target);
      const rev = revs.get(t) ?? more.get(t);
      if (!rev) {
        log(`ability page ${under(r.w.name)} redirects to a missing page ${t}; trying the hero page (${r.w.key})`);
        heroFallback.push(r.w);
        continue;
      }
      const text = await textOf(t, rev.revid);
      if (parseRedirect(text) || !mentions(text, r.w.name)) {
        log(`redirect target ${t} does not document ${r.w.name}; trying the hero page (${r.w.key})`);
        heroFallback.push(r.w);
        continue;
      }
      pages.push({ key: r.w.key, name: r.w.name, heroKey: r.w.heroKey, page: t, revid: rev.revid, status: r.w.status, section: r.w.name, abilityNum: r.w.slot, via: 'redirect' });
    }
  }

  // Hero pages.
  for (const w of heroFallback) {
    const t = under(heroName.get(w.heroKey)!);
    const rev = revs.get(t);
    const text = rev ? await textOf(t, rev.revid) : null;
    if (!rev || text === null || parseRedirect(text) || !mentions(text, w.name)) {
      missing.push(`${w.key} (${w.name})`);
      log(`ability page missing: ${w.name} (${w.key}); hero page ${t} ${rev ? 'does not mention it' : 'missing'}`);
      continue;
    }
    pages.push({ key: w.key, name: w.name, heroKey: w.heroKey, page: t, revid: rev.revid, status: w.status, section: w.name, abilityNum: w.slot, via: 'hero_page' });
  }

  // Keep the dataset order (unmodelled first, then auto) so the index diffs cleanly.
  const order = new Map(wanted.map((w, i) => [w.key, i]));
  pages.sort((a, b) => order.get(a.key)! - order.get(b.key)!);

  // Merge into the existing index (new entries replace same-key ones) so curations' citations never vanish.
  const indexPath = path.join(paths.dataDir, 'ability-pages.json');
  const prev = (await readJsonIfExists(indexPath)) as { pages?: AbilityPageEntry[] } | null;
  const fresh = new Set(pages.map((p) => p.key));
  const merged = [...(prev?.pages ?? []).filter((p) => !fresh.has(p.key)), ...pages];
  await writeAll([{ path: indexPath, content: toJson({ fetchedAt: new Date().toISOString(), pages: merged }) }]);
  const byVia = (v: AbilityPageEntry['via']) => pages.filter((p) => p.via === v).length;
  log(
    `ability pages: ${pages.length} indexed (${pages.filter((p) => p.status === 'unmodelled').length} unmodelled, ` +
      `${pages.filter((p) => p.status === 'auto').length} auto; ${byVia('ability_page')} own page, ${byVia('redirect')} redirect, ` +
      `${byVia('hero_page')} hero page), ${missing.length} missing`,
  );
  return { fetched: pages.length, missing };
}
