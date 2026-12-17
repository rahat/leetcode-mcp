import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Config } from '../src/config.js';
import type { ClientDeps } from '../src/leetcode/client.js';
import { createServer } from '../src/server.js';

export const ANON: Config = { cacheTtlScale: 1, baseUrl: 'https://leetcode.com' };
export const AUTHED: Config = { ...ANON, session: 'sess123', csrfToken: 'csrf456' };

export interface Recorded {
  body: { query: string; variables: Record<string, unknown> };
  headers: Record<string, string>;
}

/** A fake fetch that answers GraphQL requests through `handler`, recording each call. */
export function fakeFetch(handler: (body: Recorded['body'], call: number) => { status?: number; json?: unknown; text?: string; headers?: Record<string, string> }) {
  const calls: Recorded[] = [];
  const fn = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Recorded['body'];
    calls.push({ body, headers: init?.headers as Record<string, string> });
    const r = handler(body, calls.length);
    const text = r.text ?? JSON.stringify(r.json);
    return new Response(text, { status: r.status ?? 200, headers: r.headers });
  }) as typeof fetch;
  return { fetch: fn, calls };
}

export const noSleep: ClientDeps['sleep'] = async () => {};

/** Spin up the real MCP server in-process and return a connected client. */
export async function connect(config: Config, deps: ClientDeps = {}): Promise<Client> {
  const { server } = createServer(config, deps);
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(clientT);
  return client;
}

export function textOf(result: unknown): string {
  const r = result as { content: { type: string; text: string }[] };
  return r.content.map((c) => c.text).join('\n');
}
