import type { Config } from '../config.js';
import { TtlCache } from '../util/cache.js';

export type AuthMode = 'none' | 'optional' | 'required';

export type LeetCodeErrorKind = 'auth' | 'graphql' | 'http' | 'blocked' | 'network' | 'not_found';

export class LeetCodeError extends Error {
  constructor(
    message: string,
    readonly kind: LeetCodeErrorKind,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'LeetCodeError';
  }
}

export const AUTH_HELP =
  'This needs a logged-in LeetCode session (Premium for company frequency and locked editorials). ' +
  'In a browser signed in to leetcode.com open DevTools → Application → Cookies → https://leetcode.com, ' +
  'copy the values of `LEETCODE_SESSION` and `csrftoken`, and set them as the LEETCODE_SESSION and ' +
  'LEETCODE_CSRF_TOKEN environment variables in your MCP server config, then restart the server. ' +
  'Sessions expire after roughly two weeks.';

export interface GqlOptions {
  /** none: never send cookies. optional (default): send them if configured. required: fail fast without them. */
  auth?: AuthMode;
  /** Cache lifetime in ms, multiplied by LEETCODE_CACHE_TTL_SCALE. 0 or undefined disables caching for this call. */
  ttlMs?: number;
  /** Hard upper bound on the lifetime, applied after scaling (e.g. the daily challenge's UTC rollover). */
  maxTtlMs?: number;
}

interface GqlResponse<T> {
  data?: T | null;
  errors?: { message: string; path?: (string | number)[] }[];
}

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const MAX_RETRY_AFTER_MS = 30_000;
/** Whole-request budget across all attempts and waits, kept under MCP clients' usual 60 s call timeout. */
const REQUEST_BUDGET_MS = 45_000;
const ATTEMPT_TIMEOUT_MS = 20_000;

/** Retry-After is either delta-seconds or an HTTP date. Returns ms, or undefined if absent/unparseable. */
export function parseRetryAfter(header: string | null, now: number = Date.now()): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed) * 1000);
  const at = Date.parse(trimmed);
  return Number.isNaN(at) ? undefined : Math.max(at - now, 0);
}

const SIGN_IN_PATTERN = /sign in|log ?in|authenticat|permission/i;

/** Minimal counting semaphore so we never hammer leetcode.com. */
export class Semaphore {
  private active = 0;
  private readonly queue: (() => void)[] = [];
  constructor(private readonly limit: number) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) {
      // The releasing task hands its slot straight to us (active is not decremented), so a
      // newcomer can't slip in between the release and this waiter resuming.
      await new Promise<void>((resolve) => this.queue.push(resolve));
    } else {
      this.active++;
    }
    try {
      return await fn();
    } finally {
      const next = this.queue.shift();
      if (next) next();
      else this.active--;
    }
  }
}

export interface ClientDeps {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  maxRetries?: number;
  concurrency?: number;
}

export class LeetCodeClient {
  private readonly cache = new TtlCache<unknown>(500);
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly semaphore: Semaphore;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly maxRetries: number;

  constructor(
    readonly config: Config,
    deps: ClientDeps = {},
  ) {
    this.fetchImpl = deps.fetch ?? globalThis.fetch.bind(globalThis);
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.maxRetries = deps.maxRetries ?? 3;
    this.semaphore = new Semaphore(deps.concurrency ?? 2);
  }

  /** True when both session cookies are configured (validity is checked separately via userStatus). */
  get hasCredentials(): boolean {
    return Boolean(this.config.session && this.config.csrfToken);
  }

  async gql<T>(query: string, variables: Record<string, unknown> = {}, opts: GqlOptions = {}): Promise<T> {
    const auth = opts.auth ?? 'optional';
    if (auth === 'required' && !this.hasCredentials) {
      throw new LeetCodeError(AUTH_HELP, 'auth');
    }
    const withCookies = auth !== 'none' && this.hasCredentials;
    const scaled = Math.round((opts.ttlMs ?? 0) * this.config.cacheTtlScale);
    const ttl = opts.maxTtlMs === undefined ? scaled : Math.min(scaled, opts.maxTtlMs);
    const key = `${withCookies ? 'A' : 'P'}|${query}|${JSON.stringify(variables)}`;

    if (ttl > 0) {
      const hit = this.cache.get(key);
      if (hit !== undefined) return hit as T;
    }
    const pending = this.inflight.get(key);
    if (pending) return pending as Promise<T>;

    const promise = this.semaphore
      .run(() => this.request<T>(query, variables, withCookies))
      .then(({ data, partial }) => {
        // Never cache responses that came with GraphQL errors: they may be transient upstream failures.
        if (ttl > 0 && !partial) this.cache.set(key, data, ttl);
        return data;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }

  private headers(withCookies: boolean): Record<string, string> {
    const h: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Referer: `${this.config.baseUrl}/problemset/`,
      Origin: this.config.baseUrl,
      'User-Agent': USER_AGENT,
    };
    if (withCookies) {
      h.Cookie = `LEETCODE_SESSION=${this.config.session}; csrftoken=${this.config.csrfToken}`;
      h['x-csrftoken'] = this.config.csrfToken!;
    }
    return h;
  }

  private async request<T>(query: string, variables: Record<string, unknown>, withCookies: boolean): Promise<{ data: T; partial: boolean }> {
    let lastError: LeetCodeError | undefined;
    let delay = 0;
    const deadline = Date.now() + REQUEST_BUDGET_MS;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      if (attempt > 0) {
        // Out of budget: report the last failure rather than outlive the client's call timeout.
        if (Date.now() + delay + 1_000 > deadline) break;
        await this.sleep(delay);
      }
      const backoff = Math.min(500 * 2 ** attempt, 8_000);
      const attemptTimeout = Math.max(Math.min(ATTEMPT_TIMEOUT_MS, deadline - Date.now()), 1_000);

      let res: Response;
      let text: string;
      try {
        res = await this.fetchImpl(`${this.config.baseUrl}/graphql/`, {
          method: 'POST',
          headers: this.headers(withCookies),
          body: JSON.stringify({ query, variables }),
          signal: AbortSignal.timeout(attemptTimeout),
        });
        // Reading the body can also fail (connection reset, timeout mid-body), so it shares the retry boundary.
        text = await res.text();
      } catch (err) {
        lastError = new LeetCodeError(`Network error contacting leetcode.com: ${(err as Error).message}`, 'network');
        delay = backoff;
        continue;
      }

      if (res.status === 429 || res.status >= 500) {
        const retryAfterMs = parseRetryAfter(res.headers.get('retry-after'));
        const error = new LeetCodeError(
          res.status === 429
            ? `LeetCode rate limit hit (HTTP 429).${retryAfterMs ? ` It asks to wait ${Math.ceil(retryAfterMs / 1000)}s.` : ''} Try again shortly.`
            : `LeetCode server error (HTTP ${res.status}).`,
          'http',
          res.status,
        );
        // Don't block a tool call for long: if LeetCode wants a long pause, report it instead of waiting.
        if (retryAfterMs !== undefined && retryAfterMs > MAX_RETRY_AFTER_MS) throw error;
        lastError = error;
        delay = retryAfterMs ?? backoff;
        continue;
      }

      let body: GqlResponse<T> | undefined;
      try {
        body = JSON.parse(text) as GqlResponse<T>;
      } catch {
        body = undefined;
      }

      if (!body || typeof body !== 'object') {
        const blocked = res.status === 403 || /cloudflare|cf-ray|just a moment/i.test(text);
        throw new LeetCodeError(
          blocked
            ? `LeetCode blocked the request (HTTP ${res.status}, likely Cloudflare bot protection). Wait a bit and retry.`
            : `Unexpected non-JSON response from LeetCode (HTTP ${res.status}).`,
          blocked ? 'blocked' : 'http',
          res.status,
        );
      }

      const errors = body.errors ?? [];
      if (errors.length) {
        const msg = errors.map((e) => e.message).join('; ');
        if (SIGN_IN_PATTERN.test(msg)) {
          throw new LeetCodeError(
            withCookies
              ? `LeetCode rejected the session: ${msg}. Your LEETCODE_SESSION / LEETCODE_CSRF_TOKEN may have expired. ${AUTH_HELP}`
              : `LeetCode requires sign-in for this: ${msg}. ${AUTH_HELP}`,
            'auth',
            res.status,
          );
        }
        // Partial data is still useful (e.g. one nested premium-only field failed), but if an error nulled
        // out a top-level field the caller would misreport it as "not found", so fail loudly instead.
        const data = body.data as Record<string, unknown> | null | undefined;
        const nulledRoot = errors.some((e) => {
          const root = e.path?.[0];
          return !data || root === undefined || (typeof root === 'string' && (data[root] === null || data[root] === undefined));
        });
        if (nulledRoot) throw new LeetCodeError(`LeetCode GraphQL error: ${msg}`, 'graphql', res.status);
        return { data: body.data as T, partial: true };
      }

      if (body.data === null || body.data === undefined) {
        throw new LeetCodeError(
          res.ok ? 'LeetCode returned an empty response.' : `LeetCode request failed (HTTP ${res.status}).`,
          res.ok ? 'graphql' : 'http',
          res.status,
        );
      }
      return { data: body.data, partial: false };
    }
    throw lastError ?? new LeetCodeError('LeetCode request failed.', 'network');
  }
}
