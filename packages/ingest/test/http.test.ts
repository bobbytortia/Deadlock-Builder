import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ChallengeError,
  HostNotAllowedError,
  HttpClient,
  OfflineCacheMissError,
  TlsError,
  USER_AGENT,
} from '../src/http.ts';

const html = () =>
  new Response('<html>Just a moment...</html>', { status: 403, headers: { 'content-type': 'text/html; charset=UTF-8' } });
const ok = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'dbm-http-'));
});
afterEach(() => vi.useRealTimers());

/** Fake only setTimeout/Date: the cache does real file I/O, so we pump virtual time while waiting on it. */
const fake = () => vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
async function pump<T>(p: Promise<T>): Promise<void> {
  let done = false;
  p.then(
    () => (done = true),
    () => (done = true),
  );
  for (let i = 0; i < 400 && !done; i++) {
    await vi.advanceTimersByTimeAsync(500);
    await new Promise((r) => setImmediate(r));
  }
}

describe('http', () => {
  it('retries an HTML challenge twice (5 s, 30 s) and then throws ChallengeError', async () => {
    fake();
    const fetchImpl = vi.fn(async () => html());
    const http = new HttpClient({ cacheDir: dir, fetchImpl: fetchImpl as unknown as typeof fetch });
    const p = http.json('https://deadlock.wiki/api.php?x=1');
    const assertion = expect(p).rejects.toBeInstanceOf(ChallengeError);
    await pump(p.catch(() => {}));
    await assertion;
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('treats a 200 response with an HTML body as a challenge', async () => {
    fake();
    const fetchImpl = vi.fn(async () => new Response('<!DOCTYPE html>', { status: 200, headers: { 'content-type': 'application/json' } }));
    const http = new HttpClient({ cacheDir: dir, fetchImpl: fetchImpl as unknown as typeof fetch });
    const p = http.json('https://deadlock.wiki/api.php?x=2');
    const assertion = expect(p).rejects.toBeInstanceOf(ChallengeError);
    await pump(p.catch(() => {}));
    await assertion;
  });

  it('spaces requests to one host at least 1.2 s apart, even when issued concurrently', async () => {
    fake();
    const starts: number[] = [];
    const fetchImpl = vi.fn(async () => {
      starts.push(Date.now());
      return ok({ a: 1 });
    });
    const http = new HttpClient({ cacheDir: dir, fetchImpl: fetchImpl as unknown as typeof fetch });
    const ps = [1, 2, 3, 4].map((i) => http.json(`https://deadlock.wiki/api.php?n=${i}`));
    await pump(Promise.all(ps));
    await Promise.all(ps);
    expect(starts).toHaveLength(4);
    for (let i = 1; i < starts.length; i++) expect((starts[i] as number) - (starts[i - 1] as number)).toBeGreaterThanOrEqual(1200);
  });

  it('does not delay requests to different hosts against each other', async () => {
    const starts: Record<string, number> = {};
    const fetchImpl = vi.fn(async (u: string) => {
      starts[new URL(u).hostname] = Date.now();
      return ok({});
    });
    const http = new HttpClient({ cacheDir: dir, fetchImpl: fetchImpl as unknown as typeof fetch });
    await Promise.all([http.json('https://deadlock.wiki/api.php?a=1'), http.json('https://api.deadlock-api.com/v1/assets/heroes')]);
    expect(Math.abs((starts['deadlock.wiki'] as number) - (starts['api.deadlock-api.com'] as number))).toBeLessThan(500);
  });

  it('rejects hosts that are not on the allow-list, without fetching', async () => {
    const fetchImpl = vi.fn();
    const http = new HttpClient({ cacheDir: dir, fetchImpl: fetchImpl as unknown as typeof fetch });
    await expect(http.json('https://example.com/x.json')).rejects.toBeInstanceOf(HostNotAllowedError);
    await expect(http.json('http://deadlock.wiki/api.php')).rejects.toBeInstanceOf(HostNotAllowedError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('sends the descriptive User-Agent', async () => {
    let ua = '';
    const fetchImpl = vi.fn(async (_u: string, init: RequestInit) => {
      ua = (init.headers as Record<string, string>)['User-Agent'] as string;
      return ok({});
    });
    const http = new HttpClient({ cacheDir: dir, fetchImpl: fetchImpl as unknown as typeof fetch });
    await http.json('https://deadlock.wiki/api.php?ua=1');
    expect(ua).toBe(USER_AGENT);
  });

  it('serves repeated requests from the cache, honours maxAge, and --offline', async () => {
    let n = 0;
    const fetchImpl = vi.fn(async () => ok({ n: ++n }));
    const http = new HttpClient({ cacheDir: dir, fetchImpl: fetchImpl as unknown as typeof fetch, minIntervalMs: 0 });
    const url = 'https://deadlock.wiki/api.php?c=1';
    expect(await http.json(url)).toEqual({ n: 1 });
    expect(await http.json(url)).toEqual({ n: 1 });
    expect(await http.json(url, { maxAgeMs: 0 })).toEqual({ n: 2 });
    const offline = new HttpClient({ cacheDir: dir, offline: true, fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(await offline.json(url, { maxAgeMs: 0 })).toEqual({ n: 2 });
    await expect(offline.json('https://deadlock.wiki/api.php?missing=1')).rejects.toBeInstanceOf(OfflineCacheMissError);
  });

  it('fails immediately, with no retries, on a TLS verification error', async () => {
    const fetchImpl = vi.fn(async () => {
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'SELF_SIGNED_CERT_IN_CHAIN' } });
    });
    const http = new HttpClient({ cacheDir: dir, fetchImpl: fetchImpl as unknown as typeof fetch });
    await expect(http.json('https://deadlock.wiki/api.php?tls=1')).rejects.toBeInstanceOf(TlsError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
