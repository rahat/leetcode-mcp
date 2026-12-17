import { describe, expect, it, vi } from 'vitest';
import { LeetCodeClient, LeetCodeError, parseRetryAfter, Semaphore } from '../../src/leetcode/client.js';
import { ANON, AUTHED, fakeFetch, noSleep } from '../helpers.js';

describe('LeetCodeClient', () => {
  it('fails fast on auth: required without cookies, without any request', async () => {
    const f = fakeFetch(() => ({ json: { data: {} } }));
    const c = new LeetCodeClient(ANON, { fetch: f.fetch });
    await expect(c.gql('query{x}', {}, { auth: 'required' })).rejects.toMatchObject({ kind: 'auth' });
    expect(f.calls).toHaveLength(0);
  });

  it('sends cookies and csrf header only when configured and allowed', async () => {
    const f = fakeFetch(() => ({ json: { data: { ok: 1 } } }));
    const c = new LeetCodeClient(AUTHED, { fetch: f.fetch });
    await c.gql('query{a}');
    await c.gql('query{b}', {}, { auth: 'none' });
    expect(f.calls[0]!.headers.Cookie).toBe('LEETCODE_SESSION=sess123; csrftoken=csrf456');
    expect(f.calls[0]!.headers['x-csrftoken']).toBe('csrf456');
    expect(f.calls[1]!.headers.Cookie).toBeUndefined();
    expect(f.calls[0]!.headers.Referer).toContain('leetcode.com');
  });

  it('retries 429 and 5xx, then succeeds', async () => {
    const f = fakeFetch((_b, n) => (n === 1 ? { status: 429, text: 'slow down' } : n === 2 ? { status: 502, text: 'bad gateway' } : { json: { data: { v: 42 } } }));
    const c = new LeetCodeClient(ANON, { fetch: f.fetch, sleep: noSleep });
    await expect(c.gql<{ v: number }>('query{v}')).resolves.toEqual({ v: 42 });
    expect(f.calls).toHaveLength(3);
  });

  it('gives up after maxRetries', async () => {
    const f = fakeFetch(() => ({ status: 503, text: 'down' }));
    const c = new LeetCodeClient(ANON, { fetch: f.fetch, sleep: noSleep, maxRetries: 2 });
    await expect(c.gql('query{v}')).rejects.toMatchObject({ kind: 'http', status: 503 });
    expect(f.calls).toHaveLength(3);
  });

  it('maps a sign-in GraphQL error to an auth error with setup help', async () => {
    const f = fakeFetch(() => ({ json: { data: { x: null }, errors: [{ message: '🐸☕Please Register or Sign in' }] } }));
    const c = new LeetCodeClient(ANON, { fetch: f.fetch });
    const err = await c.gql('query{x}').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LeetCodeError);
    expect((err as LeetCodeError).kind).toBe('auth');
    expect((err as LeetCodeError).message).toContain('LEETCODE_SESSION');
  });

  it('mentions expiry when the configured session is rejected', async () => {
    const f = fakeFetch(() => ({ json: { errors: [{ message: 'Please sign in' }] } }));
    const c = new LeetCodeClient(AUTHED, { fetch: f.fetch });
    await expect(c.gql('query{x}')).rejects.toThrow(/may have expired/);
  });

  it('reports Cloudflare HTML as blocked', async () => {
    const f = fakeFetch(() => ({ status: 403, text: '<html><title>Just a moment...</title></html>' }));
    const c = new LeetCodeClient(ANON, { fetch: f.fetch });
    await expect(c.gql('query{x}')).rejects.toMatchObject({ kind: 'blocked' });
  });

  it('throws other GraphQL errors only when there is no data', async () => {
    const f = fakeFetch(() => ({ status: 400, json: { errors: [{ message: 'Cannot query field "nope"' }] } }));
    const c = new LeetCodeClient(ANON, { fetch: f.fetch });
    await expect(c.gql('query{nope}')).rejects.toMatchObject({ kind: 'graphql' });
  });

  it('caches by query+variables+auth and dedupes concurrent calls', async () => {
    const f = fakeFetch(() => ({ json: { data: { v: 1 } } }));
    const c = new LeetCodeClient(ANON, { fetch: f.fetch });
    await Promise.all([c.gql('query{v}', { a: 1 }, { ttlMs: 1000 }), c.gql('query{v}', { a: 1 }, { ttlMs: 1000 })]);
    await c.gql('query{v}', { a: 1 }, { ttlMs: 1000 });
    expect(f.calls).toHaveLength(1);
    await c.gql('query{v}', { a: 2 }, { ttlMs: 1000 });
    expect(f.calls).toHaveLength(2);
  });

  it('does not cache when ttl scale is 0', async () => {
    const f = fakeFetch(() => ({ json: { data: { v: 1 } } }));
    const c = new LeetCodeClient({ ...ANON, cacheTtlScale: 0 }, { fetch: f.fetch });
    await c.gql('query{v}', {}, { ttlMs: 1000 });
    await c.gql('query{v}', {}, { ttlMs: 1000 });
    expect(f.calls).toHaveLength(2);
  });
  it('keeps authenticated and anonymous responses in separate cache entries', async () => {
    const f = fakeFetch((_b, n) => ({ json: { data: { n } } }));
    const c = new LeetCodeClient(AUTHED, { fetch: f.fetch });
    const [authed, anon] = await Promise.all([
      c.gql<{ n: number }>('query{v}', {}, { ttlMs: 1000 }),
      c.gql<{ n: number }>('query{v}', {}, { auth: 'none', ttlMs: 1000 }),
    ]);
    expect(authed.n).not.toBe(anon.n); // not deduped into one request
    expect(await c.gql('query{v}', {}, { auth: 'none', ttlMs: 1000 })).toEqual(anon);
    expect(await c.gql('query{v}', {}, { ttlMs: 1000 })).toEqual(authed);
    expect(f.calls).toHaveLength(2);
    expect(f.calls.filter((x) => x.headers.Cookie)).toHaveLength(1);
  });

  it('honours a short Retry-After and only sleeps when another attempt remains', async () => {
    const sleeps: number[] = [];
    const sleep = async (ms: number) => void sleeps.push(ms);
    const f = fakeFetch((_b, n) => (n === 1 ? { status: 429, text: '', headers: { 'retry-after': '2' } } : { json: { data: { ok: 1 } } }));
    await new LeetCodeClient(ANON, { fetch: f.fetch, sleep }).gql('query{ok}');
    expect(sleeps).toEqual([2000]);

    sleeps.length = 0;
    const g = fakeFetch(() => ({ status: 429, text: '', headers: { 'retry-after': '5' } }));
    await expect(new LeetCodeClient(ANON, { fetch: g.fetch, sleep, maxRetries: 0 }).gql('query{ok}')).rejects.toMatchObject({ status: 429 });
    expect(sleeps).toEqual([]);
  });

  it('reports a long Retry-After immediately instead of retrying early', async () => {
    const sleeps: number[] = [];
    const f = fakeFetch(() => ({ status: 429, text: '', headers: { 'retry-after': '120' } }));
    const c = new LeetCodeClient(ANON, { fetch: f.fetch, sleep: async (ms) => void sleeps.push(ms) });
    await expect(c.gql('query{ok}')).rejects.toThrow(/wait 120s/);
    expect(f.calls).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });

  it('retries when the body read fails after headers arrive', async () => {
    let n = 0;
    const flaky = (async () => {
      n++;
      if (n === 1) {
        const stream = new ReadableStream({ start: (ctl) => ctl.error(new Error('ECONNRESET')) });
        return new Response(stream, { status: 200 });
      }
      return new Response(JSON.stringify({ data: { ok: 1 } }), { status: 200 });
    }) as typeof fetch;
    const c = new LeetCodeClient(ANON, { fetch: flaky, sleep: noSleep });
    await expect(c.gql('query{ok}')).resolves.toEqual({ ok: 1 });
    expect(n).toBe(2);
  });

  it('throws (and does not cache) when an error nulls a top-level field', async () => {
    const f = fakeFetch(() => ({ json: { data: { question: null }, errors: [{ message: 'upstream resolver failed', path: ['question'] }] } }));
    const c = new LeetCodeClient(ANON, { fetch: f.fetch });
    await expect(c.gql('query{question}', {}, { ttlMs: 1000 })).rejects.toMatchObject({ kind: 'graphql' });
    await expect(c.gql('query{question}', {}, { ttlMs: 1000 })).rejects.toMatchObject({ kind: 'graphql' });
    expect(f.calls).toHaveLength(2);
  });

  it('returns partial data for nested errors without caching it', async () => {
    const f = fakeFetch(() => ({ json: { data: { question: { title: 'T', extra: null } }, errors: [{ message: 'nope', path: ['question', 'extra'] }] } }));
    const c = new LeetCodeClient(ANON, { fetch: f.fetch });
    await expect(c.gql('query{question}', {}, { ttlMs: 1000 })).resolves.toEqual({ question: { title: 'T', extra: null } });
    await c.gql('query{question}', {}, { ttlMs: 1000 });
    expect(f.calls).toHaveLength(2);
  });

  it.each([[{}], [{ data: null }]])('rejects an empty envelope %j', async (json) => {
    const f = fakeFetch(() => ({ json }));
    await expect(new LeetCodeClient(ANON, { fetch: f.fetch }).gql('query{x}')).rejects.toMatchObject({ kind: 'graphql' });
  });
});

describe('LeetCodeClient limits', () => {
  it('caps the scaled TTL with maxTtlMs', async () => {
    vi.useFakeTimers();
    try {
      const f = fakeFetch(() => ({ json: { data: { v: 1 } } }));
      const c = new LeetCodeClient({ ...ANON, cacheTtlScale: 10 }, { fetch: f.fetch });
      await c.gql('query{v}', {}, { ttlMs: 1000, maxTtlMs: 500 });
      vi.advanceTimersByTime(400);
      await c.gql('query{v}', {}, { ttlMs: 1000, maxTtlMs: 500 });
      expect(f.calls).toHaveLength(1);
      vi.advanceTimersByTime(200); // 600 ms: past the cap, well inside the scaled 10 s
      await c.gql('query{v}', {}, { ttlMs: 1000, maxTtlMs: 500 });
      expect(f.calls).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops retrying once the 45 s request budget would be exceeded', async () => {
    vi.useFakeTimers();
    try {
      const slept: number[] = [];
      // Each 429 asks for 20 s: 0 s → wait 20 → 20 s → wait 20 → 40 s; another 20 s wait would pass 45 s.
      const sleep = async (ms: number) => {
        slept.push(ms);
        vi.advanceTimersByTime(ms);
      };
      const f = fakeFetch(() => ({ status: 429, text: '', headers: { 'retry-after': '20' } }));
      const c = new LeetCodeClient(ANON, { fetch: f.fetch, sleep, maxRetries: 5 });
      await expect(c.gql('query{v}')).rejects.toMatchObject({ status: 429 });
      expect(slept).toEqual([20_000, 20_000]);
      expect(f.calls).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('parseRetryAfter', () => {
  it('parses seconds and HTTP dates', () => {
    expect(parseRetryAfter('3')).toBe(3000);
    expect(parseRetryAfter(new Date(10_000).toUTCString(), 4_000)).toBe(6000);
    expect(parseRetryAfter(null)).toBeUndefined();
    expect(parseRetryAfter('soon')).toBeUndefined();
  });
});

describe('Semaphore', () => {
  it('never exceeds its limit, including tasks that start as others finish', async () => {
    const sem = new Semaphore(2);
    let active = 0;
    let max = 0;
    const task = async () => {
      active++;
      max = Math.max(max, active);
      await new Promise((r) => setTimeout(r, Math.random() * 3));
      active--;
    };
    const runs: Promise<unknown>[] = [];
    for (let i = 0; i < 20; i++) runs.push(sem.run(task).then(() => sem.run(task)));
    await Promise.all(runs);
    expect(max).toBe(2);
  });
});
