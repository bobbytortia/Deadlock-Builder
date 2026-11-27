/**
 * Rate-limited, cached, challenge-detecting HTTP client (spec §3).
 *
 * - At most one request per `minIntervalMs` (default 1200 ms) per host, enforced across concurrent callers.
 * - Only the allow-listed hosts may be contacted.
 * - A response that is not what the caller expects (HTML / Cloudflare challenge / bad status) is retried twice
 *   (5 s, 30 s) and then fails with `ChallengeError`. We never try to solve or bypass a challenge.
 * - Responses are cached on disk under `.cache/<sha1(key)>.{body,meta.json}`.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const USER_AGENT =
  'DeadlockBuildMaker/0.1 (non-commercial fan build calculator; https://deadlock.wiki credited)';

export const ALLOWED_HOSTS = ['deadlock.wiki', 'cdn.deadlock.wiki', 'api.deadlock-api.com', 'assets-bucket.deadlock-api.com'] as const;

export class ChallengeError extends Error {
  constructor(
    public readonly url: string,
    public readonly detail: string,
  ) {
    super(`Blocked or unexpected response for ${url}: ${detail}. Not retrying further and not bypassing it.`);
    this.name = 'ChallengeError';
  }
}

export class HostNotAllowedError extends Error {
  constructor(url: string) {
    super(`Host not allowed: ${url}`);
    this.name = 'HostNotAllowedError';
  }
}

export class OfflineCacheMissError extends Error {
  constructor(key: string) {
    super(`--offline: no cache entry for ${key}`);
    this.name = 'OfflineCacheMissError';
  }
}

const TLS_CODES = new Set([
  'SELF_SIGNED_CERT_IN_CHAIN',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'CERT_HAS_EXPIRED',
  'ERR_TLS_CERT_ALTNAME_INVALID',
]);

/** TLS verification failed (typically a network that re-signs HTTPS). Never retried, never bypassed. */
export class TlsError extends Error {
  constructor(
    public readonly url: string,
    public readonly code: string,
  ) {
    super(
      `TLS verification failed (${code}) for ${url}. Your network may be intercepting HTTPS. ` +
        `Fix the network, or point Node at the right CA with NODE_EXTRA_CA_CERTS=<ca.pem>. Verification is never disabled.`,
    );
    this.name = 'TlsError';
  }
}

export class HttpError extends Error {
  constructor(
    public readonly url: string,
    public readonly status: number,
  ) {
    super(`HTTP ${status} for ${url}`);
    this.name = 'HttpError';
  }
}

export type Expect = 'json' | 'text' | 'image';

export interface HttpOptions {
  cacheDir: string;
  offline?: boolean;
  force?: boolean;
  minIntervalMs?: number;
  backoffMs?: number[];
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  log?: (msg: string) => void;
}

export interface RequestOptions {
  expect: Expect;
  /** Logical cache key. Defaults to the URL. */
  cacheKey?: string;
  /** A cached entry younger than this is reused. `Infinity` = forever (default), 0 = always refetch (but still store). */
  maxAgeMs?: number;
  /** Don't read or write the cache (images are tracked by sha1 in the manifest instead). */
  noCache?: boolean;
}

interface CacheMeta {
  url: string;
  key: string;
  fetchedAt: number;
  contentType: string;
}

export interface HttpResult {
  body: Buffer;
  fromCache: boolean;
  contentType: string;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function assertAllowed(url: string): URL {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new HostNotAllowedError(url);
  }
  if (u.protocol !== 'https:' || !(ALLOWED_HOSTS as readonly string[]).includes(u.hostname)) {
    throw new HostNotAllowedError(url);
  }
  return u;
}

export class HttpClient {
  readonly opts: Required<Omit<HttpOptions, 'fetchImpl'>> & { fetchImpl: typeof fetch };
  /** Per-host queue tail: the promise of the previous scheduled slot. */
  private readonly tails = new Map<string, Promise<void>>();
  private readonly lastStart = new Map<string, number>();
  /** Counters for reporting / tests. */
  readonly stats = { network: 0, cacheHits: 0, byHost: new Map<string, number>() };
  /** Network requests, in order (url only), to prove "no new data page requests" on a second run. */
  readonly networkLog: string[] = [];

  constructor(o: HttpOptions) {
    this.opts = {
      offline: false,
      force: false,
      minIntervalMs: 1200,
      backoffMs: [5000, 30000],
      sleep: defaultSleep,
      now: () => Date.now(),
      log: () => {},
      fetchImpl: (...a: Parameters<typeof fetch>) => fetch(...a),
      ...o,
    } as HttpClient['opts'];
  }

  private cachePaths(key: string) {
    const h = createHash('sha1').update(key).digest('hex');
    return { body: path.join(this.opts.cacheDir, `${h}.body`), meta: path.join(this.opts.cacheDir, `${h}.meta.json`) };
  }

  private async readCache(key: string): Promise<{ body: Buffer; meta: CacheMeta } | null> {
    const p = this.cachePaths(key);
    try {
      const [body, meta] = await Promise.all([readFile(p.body), readFile(p.meta, 'utf8')]);
      return { body, meta: JSON.parse(meta) as CacheMeta };
    } catch {
      return null;
    }
  }

  private async writeCache(key: string, url: string, body: Buffer, contentType: string) {
    const p = this.cachePaths(key);
    await mkdir(this.opts.cacheDir, { recursive: true });
    const meta: CacheMeta = { url, key, fetchedAt: this.opts.now(), contentType };
    await writeFile(p.body, body);
    await writeFile(p.meta, JSON.stringify(meta, null, 2));
  }

  /** Wait for this host's next slot. Calls are serialised so concurrent callers can't exceed the rate. */
  private async slot(host: string): Promise<void> {
    const prev = this.tails.get(host) ?? Promise.resolve();
    const mine = prev.then(async () => {
      const last = this.lastStart.get(host);
      if (last !== undefined) {
        const wait = last + this.opts.minIntervalMs - this.opts.now();
        if (wait > 0) await this.opts.sleep(wait);
      }
      this.lastStart.set(host, this.opts.now());
    });
    this.tails.set(
      host,
      mine.catch(() => {}),
    );
    return mine;
  }

  private check(url: string, expect: Expect, status: number, contentType: string, body: Buffer): string | null {
    if (status !== 200) return `status ${status}`;
    const ct = contentType.toLowerCase();
    if (ct.includes('text/html')) return `content-type ${contentType}`;
    if (expect === 'image') {
      if (!ct.startsWith('image/')) return `content-type ${contentType} (expected image)`;
      return null;
    }
    const head = body.subarray(0, 64).toString('utf8').trimStart();
    if (head.startsWith('<')) return 'body starts with "<" (HTML)';
    if (expect === 'json' && !(head.startsWith('{') || head.startsWith('['))) return 'body is not JSON';
    return null;
  }

  async request(url: string, ro: RequestOptions): Promise<HttpResult> {
    const u = assertAllowed(url);
    const key = ro.cacheKey ?? url;
    const maxAge = ro.maxAgeMs ?? Infinity;

    if (!ro.noCache) {
      const cached = await this.readCache(key);
      if (cached) {
        const age = this.opts.now() - cached.meta.fetchedAt;
        const fresh = this.opts.offline || (!this.opts.force && age < maxAge);
        if (fresh) {
          this.stats.cacheHits++;
          return { body: cached.body, fromCache: true, contentType: cached.meta.contentType };
        }
      }
    }
    if (this.opts.offline) throw new OfflineCacheMissError(key);

    let lastDetail = '';
    const attempts = this.opts.backoffMs.length + 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) {
        const delay = this.opts.backoffMs[attempt - 1] as number;
        this.opts.log(`retrying ${url} in ${delay} ms (${lastDetail})`);
        await this.opts.sleep(delay);
      }
      await this.slot(u.hostname);
      this.stats.network++;
      this.stats.byHost.set(u.hostname, (this.stats.byHost.get(u.hostname) ?? 0) + 1);
      this.networkLog.push(url);
      let res: Response;
      try {
        res = await this.opts.fetchImpl(url, {
          headers: { 'User-Agent': USER_AGENT, Accept: ro.expect === 'json' ? 'application/json' : '*/*' },
          redirect: 'follow',
        });
      } catch (e) {
        const code = ((e as { cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code) as string | undefined;
        if (code && TLS_CODES.has(code)) throw new TlsError(url, code);
        lastDetail = `network error: ${(e as Error).message}`;
        continue;
      }
      const body = Buffer.from(await res.arrayBuffer());
      const contentType = res.headers.get('content-type') ?? '';
      if (res.status === 404) throw new HttpError(url, 404);
      const problem = this.check(url, ro.expect, res.status, contentType, body);
      if (problem === null) {
        if (!ro.noCache) await this.writeCache(key, url, body, contentType);
        return { body, fromCache: false, contentType };
      }
      lastDetail = problem;
    }
    throw new ChallengeError(url, lastDetail);
  }

  async json<T = unknown>(url: string, ro: Omit<RequestOptions, 'expect'> = {}): Promise<T> {
    const r = await this.request(url, { ...ro, expect: 'json' });
    return JSON.parse(r.body.toString('utf8')) as T;
  }

  async text(url: string, ro: Omit<RequestOptions, 'expect'> = {}): Promise<string> {
    const r = await this.request(url, { ...ro, expect: 'text' });
    return r.body.toString('utf8');
  }
}
