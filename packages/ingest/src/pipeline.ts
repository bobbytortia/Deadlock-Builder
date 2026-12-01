/** The ingest pipeline: fetch → validate → normalise → images → cross-check → validate → write. */
import path from 'node:path';
import { Dataset, type DatasetMeta } from '@dbm/schema';
import { applyApiAbilityIds, assertAbilityIds, carryOverAbilityIds } from './api-ids.ts';
import { applyApiImages, resolveApiImages, type ApiImageReport, type ApiManifest } from './images-api.ts';
import { fetchApiAssets, indexApiItems, runCrosscheck, type ApiAssets, type CrosscheckReport } from './crosscheck.ts';
import { registry as defaultRegistry } from './curation/index.ts';
import type { CurationRegistry } from './curation/types.ts';
import { IngestError, newReportSink } from './errors.ts';
import { runBuildsOnly } from './builds.ts';
import { HttpClient } from './http.ts';
import {
  applyImages,
  availableFromManifest,
  collectImageRequests,
  readManifest,
  resolveImages,
  type ImageReport,
  type Manifest,
} from './images.ts';
import {
  citedTitles,
  DATA_PAGES,
  gameUpdateIso,
  isMixedBuilds,
  mechanicsDrift,
  toWikiPageRevs,
} from './meta.ts';
import { normaliseAbilities } from './normalise/abilities.ts';
import { normaliseHeroes } from './normalise/heroes.ts';
import { normaliseInvestment } from './normalise/investment.ts';
import { buildLang, emptyLang } from './normalise/lang.ts';
import { normaliseItems } from './normalise/items.ts';
import { fixUnits } from './normalise/unit-fix.ts';
import { normaliseLevels } from './normalise/levels.ts';
import { parseJsonPage } from './raw/index.ts';
import { datasetsEqualIgnoringPulledAt, readJsonIfExists, toJson, writeAll, type OutFile } from './write.ts';
import { getRawPage, getRevisions } from './wiki.ts';

const LANG_PAGE = 'Data:Lang en.json';

export interface Options {
  offline: boolean;
  crosscheck: boolean;
  images: boolean;
  force: boolean;
  /** Also snapshot community builds after the dataset is written (default false here; the CLI enables it). */
  builds?: boolean;
  /** Image source (spec §7b). Default 'api'; 'wiki' keeps the §7 code path. */
  imagesSource?: 'api' | 'wiki';
}

export interface Paths {
  root: string;
  cacheDir: string;
  dataDir: string;
  webPublic: string;
  mechanicsMd: string;
}

export const defaultPaths = (root: string): Paths => ({
  root,
  cacheDir: path.join(root, 'packages/ingest/.cache'),
  dataDir: path.join(root, 'data'),
  webPublic: path.join(root, 'apps/web/public'),
  mechanicsMd: path.join(root, 'docs/mechanics.md'),
});

export interface PipelineResult {
  summary: string;
  unchanged: boolean;
  report: Record<string, unknown>;
  networkRequests: string[];
}

/**
 * The optional community-builds step of a full ingest. It runs after dataset.json is written, so it must never fail the
 * run: offline runs skip it, and a failure only adds a warning (the previous data/builds.json is left untouched).
 */
export async function runBuildsStep(
  opts: Pick<Options, 'builds' | 'offline' | 'force'>,
  paths: Paths,
  log: (m: string) => void,
  http: HttpClient,
  warnings: string[],
  report?: unknown,
): Promise<string> {
  if (opts.builds !== true) return '';
  if (opts.offline) {
    log('community builds skipped (offline run)');
    return ' · community builds skipped (offline)';
  }
  try {
    const b = await runBuildsOnly(paths, log, { http, force: opts.force, offline: opts.offline });
    return ` · community builds ${b.builds} (${b.heroes} heroes, ${b.failed.length} failed ids)`;
  } catch (e) {
    const msg = `community builds step failed, previous data/builds.json kept: ${(e as Error).message}`;
    warnings.push(msg);
    log(msg);
    if (report !== undefined) await writeAll([{ path: path.join(paths.dataDir, 'ingest-report.json'), content: toJson(report) }]);
    return ' · community builds FAILED (kept previous)';
  }
}

export async function runPipeline(
  opts: Options,
  paths: Paths,
  deps: { http?: HttpClient; registry?: CurationRegistry; log?: (m: string) => void } = {},
): Promise<PipelineResult> {
  const log = deps.log ?? (() => {});
  const reg = deps.registry ?? defaultRegistry;
  const http =
    deps.http ?? new HttpClient({ cacheDir: paths.cacheDir, offline: opts.offline, force: opts.force, log });
  const sink = newReportSink();

  // 1. Revisions of every page (one call per ≤50 titles).
  // The Data pages and cited pages are one request set (the stored response offline runs replay). Curated source pages are a
  // separate set: online they are queried too (getRevisions chunks at 50 titles per call), so a page edited since its curation is
  // flagged as stale; offline their revids come from the curation's own `source.revid` instead of a request that was never cached.
  const baseTitles = [...new Set([...DATA_PAGES, ...citedTitles()])];
  const revs = await getRevisions(http, baseTitles, new Set([LANG_PAGE]));
  const curatedPages = new Map<string, { revid: number; keys: string[] }>();
  const addCurated = (kind: 'ability' | 'item', reg1: Record<string, { source: { page: string; revid: number } }>) => {
    for (const [key, c] of Object.entries(reg1)) {
      const e = curatedPages.get(c.source.page) ?? { revid: c.source.revid, keys: [] };
      e.keys.push(`${kind} ${key}`);
      curatedPages.set(c.source.page, e);
    }
  };
  addCurated('ability', reg.abilities);
  addCurated('item', reg.items);
  if (opts.offline) {
    // Synthesise each curated page's revision from the curation's `source.revid`, so offline and online runs list the same
    // wikiPages when nothing is stale. The timestamp is not in the curation: reuse the previous dataset's when it holds the same
    // revision (an earlier online run), else the epoch as a placeholder.
    const prev = (await readJsonIfExists(path.join(paths.dataDir, 'dataset.json'))) as { meta?: { wikiPages?: Array<{ title: string; revid: number; timestamp: string }> } } | null;
    const known = new Map((prev?.meta?.wikiPages ?? []).map((w) => [`${w.title}#${w.revid}`, w.timestamp]));
    for (const [page, e] of curatedPages) {
      if (revs.has(page)) continue;
      revs.set(page, { title: page, revid: e.revid, timestamp: known.get(`${page}#${e.revid}`) ?? '1970-01-01T00:00:00Z', comment: '' });
    }
    log(`revisions for ${revs.size} pages; ${curatedPages.size} curated source pages taken from the curation (offline)`);
  } else {
    const wanted = [...curatedPages.keys()].filter((t) => !revs.has(t));
    for (const [t, r] of await getRevisions(http, wanted)) revs.set(t, r);
    log(`revisions for ${revs.size} pages`);
    for (const [page, e] of curatedPages) {
      const now = revs.get(page)?.revid;
      if (now !== undefined && now !== e.revid) {
        sink.warnings.push(`curation stale: page ${page} is at revision ${now}, curated against ${e.revid} (${e.keys.join(', ')})`);
      }
    }
  }

  // 2. Data pages, only when the revid is new (the http cache is keyed by title+revid).
  const raw: Record<string, unknown> = {};
  for (const t of DATA_PAGES) {
    const rev = revs.get(t);
    if (!rev && t === LANG_PAGE) continue; // optional: descriptions stay null, a warning is reported
    if (!rev) throw new IngestError(`no revision for ${t}`);
    raw[t] = parseJsonPage(t, await getRawPage(http, t, rev.revid));
  }

  // 3. Normalise.
  const lang = raw[LANG_PAGE] === undefined ? emptyLang : buildLang(raw[LANG_PAGE]);
  if (lang.size === 0) sink.warnings.push('Data:Lang en.json is unavailable: all descriptions are null (no revision recorded for it)');
  else if (lang.size < 100) sink.warnings.push(`Data:Lang en.json has only ${lang.size} strings: most descriptions will be unresolved`);
  const { heroes } = normaliseHeroes(raw['Data:HeroData.json'], raw['Data:HeroReleases.json'], sink);
  const { abilities } = normaliseAbilities(
    raw['Data:AbilityData.json'],
    raw['Data:AbilityCards.json'],
    heroes,
    lang,
    reg.abilities,
    sink,
  );
  const { items } = normaliseItems(raw['Data:ItemData.json'], raw['Data:ItemCards.json'], lang, reg.items, sink);
  const levels = normaliseLevels(raw['Data:SoulUnlockData.json']);
  const investment = normaliseInvestment(raw['Data:ItemInvestmentData.json']);

  // 3b. API assets (cross-check input; also used to detect props the wiki left in game units).
  const imagesSource = opts.imagesSource ?? 'api';
  const wantApiImages = opts.images && !opts.offline && imagesSource === 'api';
  const assets: ApiAssets | null = opts.crosscheck || wantApiImages ? await fetchApiAssets(http) : null;
  if (assets) applyApiAbilityIds({ abilities }, assets.apiItems);
  else {
    carryOverAbilityIds({ abilities }, await readJsonIfExists(path.join(paths.dataDir, 'dataset.json')));
    sink.warnings.push('ability ids carried over from the previous dataset.json (API assets not fetched)');
  }
  assertAbilityIds({ abilities });
  fixUnits([...abilities, ...items], assets ? indexApiItems(assets.apiItems) : null, sink);
  if (!opts.crosscheck) sink.warnings.push('--no-crosscheck: game-unit props could not be detected/converted (only unitSuspect is listed)');

  // 4. Images.
  const manifestPath = path.join(paths.dataDir, 'images.json');
  let manifest: Manifest = await readManifest(manifestPath);
  let imageReport: ImageReport = { missing: [], collisions: [], downloaded: 0, unchanged: 0 };
  let available: Set<string>;
  let apiImageReport: ApiImageReport | null = null;
  if (wantApiImages && assets) {
    const r = await resolveApiImages(http, { heroes, abilities, items }, assets, manifest as unknown as ApiManifest, paths.webPublic, opts.force);
    applyApiImages({ heroes, abilities, items }, r.paths);
    manifest = r.manifest as unknown as Manifest;
    apiImageReport = r.report;
    available = new Set(Object.keys(r.manifest));
  } else if (opts.images && !opts.offline) {
    const r = await resolveImages(http, collectImageRequests({ heroes, abilities, items }), manifest, paths.webPublic);
    manifest = r.manifest;
    available = r.available;
    imageReport = r.report;
  } else {
    available = availableFromManifest(manifest, paths.webPublic);
    if (opts.images && opts.offline) sink.warnings.push('--offline: images were not resolved; existing manifest kept');
  }
  if (!apiImageReport) applyImages({ heroes, abilities, items }, available);

  // 5. Warnings: mixed builds, mechanics drift.
  const { mixed, builds } = isMixedBuilds(revs);
  if (mixed) sink.warnings.push(`mixed Deadbot builds: ${JSON.stringify(builds)}`);
  sink.warnings.push(...(await mechanicsDrift(paths.mechanicsMd, revs)));

  // 6. Cross-check.
  let cc: CrosscheckReport;
  if (assets) {
    cc = runCrosscheck(assets, { heroes, abilities, items });
    if (cc.damageMismatches.length) {
      const lines = cc.damageMismatches.slice(0, 40).map((m) => `  ${m.owner} ${m.field}: wiki ${m.wiki} vs api ${m.api}`);
      throw new IngestError(`cross-check found ${cc.damageMismatches.length} damage-field mismatch(es):\n${lines.join('\n')}`);
    }
  } else {
    cc = {
      ran: false,
      apiClientVersion: null,
      compared: { heroes: 0, weapons: 0, items: 0, abilities: 0, values: 0 },
      unitConversions: 0,
      damageMismatches: [],
      otherMismatches: [],
      notes: ['skipped (--no-crosscheck)'],
    };
  }

  // 7. Assemble + validate.
  const meta: DatasetMeta = {
    schemaVersion: 1,
    source: 'https://deadlock.wiki',
    licence: 'CC BY-NC-SA 4.0',
    gameUpdate: gameUpdateIso(raw['Data:LatestUpdate.json']),
    pulledAt: new Date().toISOString(),
    wikiPages: toWikiPageRevs(revs),
    mixedBuilds: mixed,
    crosscheck: {
      ran: cc.ran,
      apiClientVersion: cc.apiClientVersion,
      damageMismatches: cc.damageMismatches.length,
      otherMismatches: cc.otherMismatches.length,
    },
  };
  const parsed = Dataset.safeParse({ meta, heroes, abilities, items, levels, investment, globalConditions: reg.global });
  if (!parsed.success) {
    const lines = parsed.error.issues.slice(0, 40).map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new IngestError(`Dataset.parse failed (${parsed.error.issues.length} issues):\n${lines.join('\n')}`);
  }
  const dataset = parsed.data;

  // 8. Reports.
  // When images were not resolved this run (offline or --no-images), keep the previous report's real counts.
  const imagesResolved = opts.images && !opts.offline;
  const prevImages = apiImageReport || imagesResolved
    ? null
    : (((await readJsonIfExists(path.join(paths.dataDir, 'ingest-report.json'))) as { images?: Record<string, unknown> } | null)?.images ?? null);
  const statusCounts: Record<string, number> = { curated: 0, auto: 0, unmodelled: 0, no_damage: 0 };
  const unmodelled: string[] = [];
  for (const o of [...dataset.abilities, ...dataset.items]) {
    statusCounts[o.modelStatus] = (statusCounts[o.modelStatus] ?? 0) + 1;
    if (o.modelStatus === 'unmodelled') unmodelled.push(o.key);
  }
  const curatedA = dataset.abilities.filter((a) => a.modelStatus === 'curated').length;
  const curatedI = dataset.items.filter((i) => i.modelStatus === 'curated').length;
  const counts = { heroes: dataset.heroes.length, abilities: dataset.abilities.length, items: dataset.items.length, levels: dataset.levels.length };
  const report = {
    counts,
    excludedItems: Object.fromEntries(Object.entries(sink.excludedItems).map(([k, v]) => [k, v.sort()])),
    unknownUnits: sink.unknownUnits,
    nullTypeSections: sink.nullTypeSections,
    altFireFallbacks: sink.altFireFallbacks,
    unresolvedDescriptions: { count: sink.unresolvedDescriptions.length, entries: sink.unresolvedDescriptions },
    images: apiImageReport ?? (prevImages ? { ...prevImages, resolvedThisRun: false } : {
      missing: imageReport.missing,
      collisions: imageReport.collisions,
      downloaded: imageReport.downloaded,
      unchanged: imageReport.unchanged,
      resolvedThisRun: imagesResolved,
      source: 'wiki',
    }),
    modelStatus: { counts: statusCounts, unmodelled: unmodelled.sort() },
    heroStartingResists: sink.heroStartingResists,
    formDifferences: sink.formDifferences,
    emptyStringProps: sink.skippedEmptyStrings,
    nullValueProps: sink.nullValueProps,
    sentinelsDropped: {
      total: sink.sentinelsDropped.length,
      byKey: sink.sentinelsDropped.reduce<Record<string, number>>((m, s) => ((m[s.key] = (m[s.key] ?? 0) + 1), m), {}),
    },
    unitConverted: sink.unitConverted,
    unitSuspect: sink.unitSuspect,
    innateStatsIgnored: sink.ignoredInnate,
    innateStatsMissingProp: sink.missingInnateProps,
    warnings: sink.warnings,
  };

  // 9. Write (all or nothing).
  const datasetPath = path.join(paths.dataDir, 'dataset.json');
  const old = await readJsonIfExists(datasetPath);
  const unchanged = old !== null && datasetsEqualIgnoringPulledAt(old, dataset);
  const files: OutFile[] = [
    { path: path.join(paths.dataDir, 'ingest-report.json'), content: toJson(report) },
    { path: path.join(paths.dataDir, 'crosscheck-report.json'), content: toJson(cc) },
  ];
  if (!unchanged) files.push({ path: datasetPath, content: toJson(dataset) });
  if (opts.images && !opts.offline) files.push({ path: manifestPath, content: toJson(manifest) });
  await writeAll(files);

  const buildsSummary = await runBuildsStep(opts, paths, log, http, sink.warnings, report);

  const summary =
    `heroes ${counts.heroes} · abilities ${counts.abilities} · items ${counts.items} · ` +
    `curated ${curatedA}/${curatedI} · auto ${statusCounts.auto} · unmodelled ${statusCounts.unmodelled} · ` +
    `warnings ${sink.warnings.length}` + buildsSummary;
  return { summary, unchanged, report, networkRequests: http.networkLog };
}

export interface ImagesOnlyOptions {
  force: boolean;
  offline?: boolean;
}

/**
 * `--images-only` (spec §7b): reads the existing data/dataset.json, touches no wiki page, resolves and downloads
 * images from the community API, and rewrites dataset.json, images.json and the report's `images` section.
 */
export async function runImagesOnly(
  opts: ImagesOnlyOptions,
  paths: Paths,
  deps: { http?: HttpClient; log?: (m: string) => void } = {},
): Promise<{ summary: string; report: ApiImageReport; networkRequests: string[] }> {
  const log = deps.log ?? (() => {});
  const http = deps.http ?? new HttpClient({ cacheDir: paths.cacheDir, offline: opts.offline ?? false, force: opts.force, log });
  const datasetPath = path.join(paths.dataDir, 'dataset.json');
  const old = await readJsonIfExists(datasetPath);
  if (old === null) throw new IngestError(`--images-only needs an existing ${datasetPath}; run a full ingest first`);
  const dataset = Dataset.parse(old);
  const assets = await fetchApiAssets(http);
  const manifestPath = path.join(paths.dataDir, 'images.json');
  const oldManifest = (await readManifest(manifestPath)) as unknown as ApiManifest;
  const r = await resolveApiImages(http, dataset, assets, oldManifest, paths.webPublic, opts.force);
  applyApiImages(dataset, r.paths);
  applyApiAbilityIds(dataset, assets.apiItems);
  const parsed = Dataset.safeParse(dataset);
  if (!parsed.success) {
    const lines = parsed.error.issues.slice(0, 40).map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new IngestError(`Dataset.parse failed after applying images:\n${lines.join('\n')}`);
  }
  const reportPath = path.join(paths.dataDir, 'ingest-report.json');
  const oldReport = ((await readJsonIfExists(reportPath)) ?? {}) as Record<string, unknown>;
  await writeAll([
    { path: datasetPath, content: toJson(parsed.data) },
    { path: manifestPath, content: toJson(r.manifest) },
    { path: reportPath, content: toJson({ ...oldReport, images: r.report }) },
  ]);
  const t = r.report.byType;
  const sum = (k: 'downloaded' | 'unchanged' | 'missing') => t.hero_card[k] + t.hero_icon[k] + t.ability[k] + t.item[k];
  log(`stale files removed: ${r.report.stale.length}`);
  return {
    summary: `images (deadlock-api) · downloaded ${sum('downloaded')} · unchanged ${sum('unchanged')} · missing ${sum('missing')} · stale removed ${r.report.stale.length} · bytes ${r.report.bytesDownloaded}`,
    report: r.report,
    networkRequests: http.networkLog,
  };
}
