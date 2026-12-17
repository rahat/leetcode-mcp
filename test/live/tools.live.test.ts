/**
 * Smoke tests against the real leetcode.com GraphQL API.
 * Run with `npm run test:live`. Premium tests also need LEETCODE_SESSION and LEETCODE_CSRF_TOKEN.
 * These catch LeetCode schema changes, so run them after any upgrade or when a tool starts failing.
 */
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';
import { connect, textOf } from '../helpers.js';

const LIVE = Boolean(process.env.LIVE);
const config = loadConfig();
const HAS_AUTH = Boolean(config.session && config.csrfToken);

async function call(client: Client, name: string, args: Record<string, unknown> = {}): Promise<string> {
  const res = await client.callTool({ name, arguments: args });
  const out = textOf(res);
  if (res.isError) throw new Error(`${name} failed: ${out}`);
  return out;
}

describe.skipIf(!LIVE)('live: public tools', () => {
  let client: Client;
  beforeAll(async () => {
    client = await connect({ ...config, session: undefined, csrfToken: undefined });
  });

  it('get_daily_challenge', async () => {
    const out = await call(client, 'get_daily_challenge', { includeProblem: true });
    expect(out).toMatch(/# Daily challenge, \d{4}-\d{2}-\d{2}/);
    expect(out).toContain('## Description');
  });

  it('search_problems by tag + difficulty', async () => {
    const out = await call(client, 'search_problems', { tags: ['monotonic-stack'], difficulty: 'medium', limit: 5 });
    expect(out).toMatch(/\*\*\d+\*\* matching problems/);
    expect(out).toContain('Monotonic Stack');
  });

  it('search_problems by keyword and newest-first', async () => {
    expect(await call(client, 'search_problems', { keyword: 'temperatures', limit: 5 })).toContain('daily-temperatures');
    expect(await call(client, 'search_problems', { sortBy: 'id', order: 'desc', limit: 3 })).toMatch(/\| \d{4} \|/);
  });

  it('get_problem by slug and by ID', async () => {
    expect(await call(client, 'get_problem', { problem: 'two-sum', language: 'python3' })).toContain('```python');
    const out = await call(client, 'get_problem', { problem: '739' });
    expect(out).toContain('# 739. Daily Temperatures');
    expect(out).toContain('10^5');
  });

  it('get_random_problem', async () => {
    expect(await call(client, 'get_random_problem', { difficulty: 'easy', premium: false })).toContain('**Difficulty:** Easy');
  });

  it('list_tags', async () => {
    expect(await call(client, 'list_tags', { query: 'dynamic' })).toContain('dynamic-programming');
  });

  it('community solutions list + detail', async () => {
    const list = await call(client, 'list_community_solutions', { problem: 'daily-temperatures', sort: 'votes', tags: ['java'], limit: 3 });
    const topicId = Number(list.match(/^\| (\d+) \|/m)?.[1]);
    expect(topicId).toBeGreaterThan(0);
    const sol = await call(client, 'get_community_solution', { topicId });
    expect(sol).toContain('**Author:**');
    // Undecoded content shows up as a literal \n right before Markdown structure; code may legitimately contain "\n".
    expect(sol).not.toMatch(/\\n(#|```|\\n)/);
    expect(sol.split('---').slice(1).join('---')).toMatch(/\n/);
  });

  it('get_editorial (free) inlines playground code', async () => {
    const out = await call(client, 'get_editorial', { problem: 'two-sum', language: 'java' });
    expect(out).toContain('```java');
    expect(out).not.toContain('<iframe');
  });

  it('get_editorial (premium) is reported as locked', async () => {
    expect(await call(client, 'get_editorial', { problem: 'daily-temperatures' })).toContain('locked');
  });

  it('get_user_profile', async () => {
    // Use whoever wrote the current top Two Sum solution rather than hard-coding a real person's account.
    const list = await call(client, 'list_community_solutions', { problem: 'two-sum', sort: 'votes', limit: 1 });
    const username = list.match(/^\| \d+ \| .+? \| ([^|\s]+) \|/m)?.[1];
    expect(username).toBeTruthy();
    expect(await call(client, 'get_user_profile', { username: username!, recentLimit: 2 })).toContain('## Solved');
  });

  it('list_contests', async () => {
    expect(await call(client, 'list_contests', { pastLimit: 2 })).toMatch(/Weekly Contest|Biweekly Contest/);
  });

  it('list_companies + public company counts', async () => {
    expect(await call(client, 'list_companies', { query: 'google' })).toContain('| Google | google |');
    expect(await call(client, 'get_company_problems', { company: 'Meta' })).toContain('# Meta (`facebook`)');
  });
});

describe.skipIf(!LIVE || !HAS_AUTH)('live: authenticated tools', () => {
  let client: Client;
  beforeAll(async () => {
    client = await connect(config);
  });

  it('auth_status', async () => {
    expect(await call(client, 'auth_status')).toContain('Signed in');
  });

  it('get_company_problems returns frequency rows (Premium) or a clear explanation', async () => {
    const out = await call(client, 'get_company_problems', { company: 'Google', timeframe: 'thirty-days', limit: 5 });
    expect(out).toMatch(/by frequency|not Premium/);
  });

  it('search_problems status filter', async () => {
    expect(await call(client, 'search_problems', { status: 'solved', limit: 3 })).toMatch(/matching problems|No problems match/);
  });
});
