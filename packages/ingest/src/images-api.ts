/** Images from the community API (spec §7b): deadlock-api asset URLs, downloaded from assets-bucket.deadlock-api.com. */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Dataset } from '@dbm/schema';
import type { HttpClient } from './http.ts';
import { diskPathFor } from './images.ts';

type Json = Record<string, unknown>;
export type ApiOwnerType = 'hero_card' | 'hero_icon' | 'ability' | 'item';

export interface ApiManifestEntry {
  source: 'deadlock-api';
  url: string;
  sha256: string;
  bytes: number;
  contentType: string;
}
export type ApiManifest = Record<string, ApiManifestEntry>;

export interface ApiImageReport {
  source: 'deadlock-api';
  byType: Record<ApiOwnerType, { downloaded: number; unchanged: number; missing: number }>;
  missing: Array<{ type: ApiOwnerType; key: string; reason: string }>;
  stale: string[];
  bytesDownloaded: number;
}

export interface ApiImageResult {
  manifest: ApiManifest;
  /** `<type>:<key>` → local web path, or null when missing. */
  paths: Map<string, string | null>;
  report: ApiImageReport;
}

export const MIN_BYTES = 500;
const OK_TYPES = ['image/webp', 'image/png'];

const FIELDS: Record<ApiOwnerType, string[]> = {
  hero_card: ['icon_hero_card_webp', 'icon_hero_card'],
  hero_icon: ['icon_image_small_webp', 'icon_image_small'],
  ability: ['image_webp', 'image'],
  item: ['shop_image_webp', 'shop_image', 'image_webp', 'image'],
};

const firstUrl = (src: Json | undefined, fields: string[]): string | null => {
  if (!src) return null;
  for (const f of fields) {
    const v = src[f];
    if (typeof v === 'string' && v.length > 0) return v;
  }
  return null;
};

export interface ApiOwner {
  type: ApiOwnerType;
  key: string;
  localPath: string | null;
  url: string | null;
  reason: string | null;
}

const ext = (url: string) => (url.split('?')[0] as string).toLowerCase().endsWith('.webp') ? 'webp' : 'png';

/** Source mapping (spec §7b table). */
export function mapOwners(
  d: Pick<Dataset, 'heroes' | 'abilities' | 'items'>,
  apiHeroes: Json[],
  apiItems: Json[],
): ApiOwner[] {
  const heroById = new Map(apiHeroes.map((h) => [Number(h.id), h]));
  const itemByClass = new Map(apiItems.map((i) => [String(i.class_name), i]));
  const out: ApiOwner[] = [];
  const add = (type: ApiOwnerType, key: string, dir: string, base: string, src: Json | undefined, fields: string[], why: string) => {
    const url = firstUrl(src, fields);
    out.push({
      type, key, url,
      localPath: url ? `/img/${dir}/${base}.${ext(url)}` : null,
      reason: url ? null : why,
    });
  };
  for (const h of d.heroes) {
    const ah = heroById.get(h.id);
    const imgs = ah?.images as Json | undefined;
    const why = ah ? 'no image field on API hero' : 'hero not found in API';
    add('hero_card', h.key, 'heroes', `${h.key}_card`, imgs, FIELDS.hero_card, why);
    add('hero_icon', h.key, 'heroes', h.key, imgs, FIELDS.hero_icon, why);
  }
  for (const a of d.abilities)
    add('ability', a.key, 'abilities', a.key, itemByClass.get(a.key), FIELDS.ability, itemByClass.has(a.key) ? 'no image field on API ability' : 'ability not found in API');
  for (const i of d.items)
    add('item', i.key, 'items', i.key, itemByClass.get(i.key), FIELDS.item, itemByClass.has(i.key) ? 'no image field on API item' : 'item not found in API');
  return out;
}

export async function resolveApiImages(
  http: HttpClient,
  d: Pick<Dataset, 'heroes' | 'abilities' | 'items'>,
  assets: { apiHeroes: Json[]; apiItems: Json[] },
  oldManifest: ApiManifest,
  webPublicRoot: string,
  force: boolean,
): Promise<ApiImageResult> {
  const zero = () => ({ downloaded: 0, unchanged: 0, missing: 0 });
  const report: ApiImageReport = {
    source: 'deadlock-api',
    byType: { hero_card: zero(), hero_icon: zero(), ability: zero(), item: zero() },
    missing: [],
    stale: [],
    bytesDownloaded: 0,
  };
  const manifest: ApiManifest = {};
  const paths = new Map<string, string | null>();
  const downloadedPaths = new Map<string, ApiManifestEntry | null>(); // path → result, so a shared path is fetched once

  for (const o of mapOwners(d, assets.apiHeroes, assets.apiItems)) {
    const id = `${o.type}:${o.key}`;
    const miss = (reason: string) => {
      report.byType[o.type].missing++;
      report.missing.push({ type: o.type, key: o.key, reason });
      paths.set(id, null);
    };
    if (!o.url || !o.localPath) {
      miss(o.reason ?? 'no source');
      continue;
    }
    const disk = diskPathFor(webPublicRoot, o.localPath);
    if (downloadedPaths.has(o.localPath)) {
      const e = downloadedPaths.get(o.localPath);
      if (e) paths.set(id, o.localPath);
      else miss('shared path failed');
      continue;
    }
    const old = oldManifest[o.localPath];
    if (!force && old && old.url === o.url && existsSync(disk)) {
      manifest[o.localPath] = old;
      downloadedPaths.set(o.localPath, old);
      report.byType[o.type].unchanged++;
      paths.set(id, o.localPath);
      continue;
    }
    const res = await http.request(o.url, { expect: 'image', noCache: true });
    const ct = res.contentType.split(';')[0]!.trim().toLowerCase();
    if (!OK_TYPES.includes(ct)) {
      downloadedPaths.set(o.localPath, null);
      miss(`unsupported content-type ${ct}`);
      continue;
    }
    if (res.body.length <= MIN_BYTES) {
      downloadedPaths.set(o.localPath, null);
      miss(`too small (${res.body.length} bytes)`);
      continue;
    }
    await mkdir(path.dirname(disk), { recursive: true });
    await writeFile(disk, res.body);
    const entry: ApiManifestEntry = {
      source: 'deadlock-api', url: o.url, sha256: createHash('sha256').update(res.body).digest('hex'),
      bytes: res.body.length, contentType: ct,
    };
    manifest[o.localPath] = entry;
    downloadedPaths.set(o.localPath, entry);
    report.byType[o.type].downloaded++;
    report.bytesDownloaded += res.body.length;
    paths.set(id, o.localPath);
  }

  report.stale = await removeStale(webPublicRoot, new Set(Object.keys(manifest)));
  return { manifest, paths, report };
}

/** Delete files under img/{heroes,abilities,items} that no owner references any more. Returns the web paths removed. */
export async function removeStale(webPublicRoot: string, used: Set<string>): Promise<string[]> {
  const removed: string[] = [];
  for (const dir of ['heroes', 'abilities', 'items']) {
    const abs = path.join(webPublicRoot, 'img', dir);
    let names: string[];
    try {
      names = await readdir(abs);
    } catch {
      continue;
    }
    for (const n of names) {
      const web = `/img/${dir}/${n}`;
      if (!used.has(web)) {
        await unlink(path.join(abs, n));
        removed.push(web);
      }
    }
  }
  return removed.sort();
}

/** Set every image field from the result (null when missing). Mutates. */
export function applyApiImages(d: Pick<Dataset, 'heroes' | 'abilities' | 'items'>, paths: Map<string, string | null>): void {
  for (const h of d.heroes) {
    h.images.card = paths.get(`hero_card:${h.key}`) ?? null;
    h.images.icon = paths.get(`hero_icon:${h.key}`) ?? null;
  }
  for (const a of d.abilities) a.image = paths.get(`ability:${a.key}`) ?? null;
  for (const i of d.items) i.image = paths.get(`item:${i.key}`) ?? null;
}
