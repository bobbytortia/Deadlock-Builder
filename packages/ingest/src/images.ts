/** Resolve, download and record wiki images (spec §7). */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Dataset } from '@dbm/schema';
import type { HttpClient } from './http.ts';
import { getImageInfo, type ImageInfo } from './wiki.ts';

export interface ImageRequest {
  /** Site-relative path used inside dataset.json, e.g. `/img/heroes/hero_haze.png`. */
  webPath: string;
  /** Wiki file title, e.g. `File:Haze.png`. */
  title: string;
}

export interface ManifestEntry {
  title: string;
  url: string;
  sha1: string;
  width: number;
  height: number;
}
export type Manifest = Record<string, ManifestEntry>;

export interface ImageReport {
  missing: Array<{ webPath: string; title: string; reason: string }>;
  collisions: Array<{ title: string; webPaths: string[] }>;
  downloaded: number;
  unchanged: number;
}

const UI: ImageRequest[] = [
  { webPath: '/img/ui/weapon.png', title: 'File:Weapon Icon.png' },
  { webPath: '/img/ui/spirit.png', title: 'File:Spirit Icon.png' },
  { webPath: '/img/ui/vitality.png', title: 'File:Vitality Icon.png' },
];

/** Expected images, derived from the (placeholder-pathed) dataset. */
export function collectImageRequests(d: Pick<Dataset, 'heroes' | 'abilities' | 'items'>): ImageRequest[] {
  const out: ImageRequest[] = [...UI];
  for (const h of d.heroes) {
    if (h.images.card) out.push({ webPath: h.images.card, title: `File:${h.name} card.png` });
    if (h.images.icon) out.push({ webPath: h.images.icon, title: `File:${h.name}.png` });
  }
  for (const a of d.abilities) if (a.image) out.push({ webPath: a.image, title: `File:${a.name}.png` });
  for (const i of d.items) if (i.image) out.push({ webPath: i.image, title: `File:${i.name}.png` });
  return out;
}

export const diskPathFor = (webRoot: string, webPath: string) => path.join(webRoot, webPath.replace(/^\/img\//, 'img/'));

export async function readManifest(file: string): Promise<Manifest> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as Manifest;
  } catch {
    return {};
  }
}

export function checkInfo(info: ImageInfo): string | null {
  if (info.mime !== 'image/png' && info.mime !== 'image/jpeg') return `unsupported mime ${info.mime}`;
  if (info.width < 32) return `too small (${info.width}px wide)`;
  return null;
}

export interface ResolveResult {
  manifest: Manifest;
  available: Set<string>;
  report: ImageReport;
}

export async function resolveImages(
  http: HttpClient,
  requests: ImageRequest[],
  oldManifest: Manifest,
  webPublicRoot: string,
): Promise<ResolveResult> {
  const report: ImageReport = { missing: [], collisions: [], downloaded: 0, unchanged: 0 };

  const byTitle = new Map<string, string[]>();
  for (const r of requests) byTitle.set(r.title, [...(byTitle.get(r.title) ?? []), r.webPath]);
  for (const [title, paths] of byTitle) if (paths.length > 1) report.collisions.push({ title, webPaths: paths });

  const infos = await getImageInfo(http, [...byTitle.keys()]);
  const manifest: Manifest = {};
  const available = new Set<string>();
  for (const r of requests) {
    const info = infos.get(r.title);
    if (!info) {
      report.missing.push({ webPath: r.webPath, title: r.title, reason: 'file not found on wiki' });
      continue;
    }
    const bad = checkInfo(info);
    if (bad) {
      report.missing.push({ webPath: r.webPath, title: r.title, reason: bad });
      continue;
    }
    const disk = diskPathFor(webPublicRoot, r.webPath);
    const old = oldManifest[r.webPath];
    if (old && old.sha1 === info.sha1 && existsSync(disk)) {
      report.unchanged++;
    } else {
      const res = await http.request(info.url, { expect: 'image', noCache: true });
      await mkdir(path.dirname(disk), { recursive: true });
      await writeFile(disk, res.body);
      report.downloaded++;
    }
    manifest[r.webPath] = { title: info.title, url: info.url, sha1: info.sha1, width: info.width, height: info.height };
    available.add(r.webPath);
  }
  return { manifest, available, report };
}

/** `--no-images`: trust the existing manifest, but only for files that are still on disk. */
export function availableFromManifest(manifest: Manifest, webPublicRoot: string): Set<string> {
  return new Set(Object.keys(manifest).filter((p) => existsSync(diskPathFor(webPublicRoot, p))));
}

/** Null out every image path that has no downloaded file. Mutates. */
export function applyImages(d: Pick<Dataset, 'heroes' | 'abilities' | 'items'>, available: Set<string>): void {
  // An API-sourced file may be .webp where the normaliser's placeholder says .png.
  const f = (p: string | null) => {
    if (!p) return null;
    if (available.has(p)) return p;
    const webp = p.replace(/\.png$/, '.webp');
    return available.has(webp) ? webp : null;
  };
  for (const h of d.heroes) {
    h.images.card = f(h.images.card);
    h.images.icon = f(h.images.icon);
  }
  for (const a of d.abilities) a.image = f(a.image);
  for (const i of d.items) i.image = f(i.image);
}
