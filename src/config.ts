export interface Config {
  /** Value of the LEETCODE_SESSION cookie, if the user provided one. */
  session?: string;
  /** Value of the csrftoken cookie, if the user provided one. */
  csrfToken?: string;
  /** Multiplier applied to every cache TTL (0 disables caching). */
  cacheTtlScale: number;
  baseUrl: string;
}

/** Strip whitespace, surrounding quotes and an accidental `name=` prefix pasted from DevTools. */
function cleanCookie(raw: string | undefined, name: string): string | undefined {
  if (!raw) return undefined;
  const unquote = (s: string) => s.trim().replace(/^["']|["']$/g, '').trim();
  // Handles `"name=value; Path=/"` as well as `name="value"`: strip outer quotes, the name prefix,
  // cookie attributes, then any quotes left around the bare value.
  let v = unquote(raw);
  const prefix = `${name}=`;
  if (v.toLowerCase().startsWith(prefix.toLowerCase())) v = v.slice(prefix.length);
  v = unquote(v.replace(/;.*$/, ''));
  return v || undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const scaleRaw = env.LEETCODE_CACHE_TTL_SCALE;
  const scale = scaleRaw === undefined || scaleRaw === '' ? 1 : Number(scaleRaw);
  return {
    session: cleanCookie(env.LEETCODE_SESSION, 'LEETCODE_SESSION'),
    csrfToken: cleanCookie(env.LEETCODE_CSRF_TOKEN ?? env.LEETCODE_CSRFTOKEN, 'csrftoken'),
    cacheTtlScale: Number.isFinite(scale) && scale >= 0 ? scale : 1,
    baseUrl: 'https://leetcode.com',
  };
}
