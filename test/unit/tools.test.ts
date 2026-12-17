import { describe, expect, it } from 'vitest';
import { ANON, AUTHED, connect, fakeFetch, textOf } from '../helpers.js';

const COMPANIES = { companyTags: [{ name: 'Meta', slug: 'facebook', questionCount: 1374 }, { name: 'Google', slug: 'google', questionCount: 2290 }] };

function route(query: string, variables: Record<string, unknown>, extra: Record<string, unknown> = {}): unknown {
  for (const [needle, value] of Object.entries(extra)) if (query.includes(needle)) return { data: value };
  if (query.includes('problemsetQuestionListV2')) {
    return { data: { problemsetQuestionListV2: { questions: [{ questionFrontendId: '739', titleSlug: 'daily-temperatures', title: 'Daily Temperatures' }] } } };
  }
  if (query.includes('companyTags')) return { data: COMPANIES };
  if (query.includes('favoriteDetailV2')) {
    const slug = String(variables.favoriteSlug);
    return { data: { favoriteDetailV2: { questionNumber: slug.endsWith('thirty-days') ? 11 : 100 } } };
  }
  if (query.includes('question(titleSlug')) {
    return {
      data: {
        question: {
          questionId: '739',
          questionFrontendId: '739',
          title: 'Daily Temperatures',
          titleSlug: variables.titleSlug,
          content: '<p>Find the <code>i<sup>th</sup></code> day.</p>',
          difficulty: 'Medium',
          likes: 1,
          dislikes: 0,
          isPaidOnly: false,
          categoryTitle: 'Algorithms',
          stats: '{"acRate": "69.4%", "totalAccepted": "2M", "totalSubmission": "2.9M"}',
          hints: ['Use a stack.'],
          exampleTestcaseList: ['[73,74]'],
          similarQuestions: '[{"title":"Online Stock Span","titleSlug":"online-stock-span","difficulty":"Medium"}]',
          topicTags: [{ name: 'Stack', slug: 'stack' }],
          codeSnippets: [{ lang: 'Java', langSlug: 'java', code: 'class Solution {}' }],
          solution: null,
          status: null,
          companyTagStatsV2: null,
        },
      },
    };
  }
  throw new Error(`unrouted query: ${query.slice(0, 80)}`);
}

describe('tools (mocked LeetCode)', () => {
  it('lists all tools with read-only annotations', async () => {
    const client = await connect(ANON, { fetch: fakeFetch(() => ({ json: {} })).fetch });
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        'auth_status',
        'get_community_solution',
        'get_company_problems',
        'get_daily_challenge',
        'get_editorial',
        'get_problem',
        'get_random_problem',
        'get_user_profile',
        'list_community_solutions',
        'list_companies',
        'list_contests',
        'list_tags',
        'search_problems',
      ].sort(),
    );
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
  });

  it('get_problem resolves a frontend ID to a slug and renders Markdown', async () => {
    const f = fakeFetch((b) => ({ json: route(b.query, b.variables) }));
    const client = await connect(ANON, { fetch: f.fetch });
    const res = await client.callTool({ name: 'get_problem', arguments: { problem: '739', language: 'java' } });
    const out = textOf(res);
    expect(res.isError).toBeFalsy();
    expect(out).toContain('# 739. Daily Temperatures');
    expect(out).toContain('`i^th`');
    expect(out).toContain('```java\nclass Solution {}\n```');
    expect(out).toContain('Online Stock Span (`online-stock-span`, Medium)');
    expect(f.calls[0]!.body.variables).toMatchObject({ filters: { frontendIdFilter: { rangeLeft: 739, rangeRight: 739 } } });
    // Anonymous: company stats are never requested.
    expect(f.calls.some((c) => c.body.query.includes('companyTagStatsV2'))).toBe(false);
  });

  it('search_problems with status but no cookies returns a tool error', async () => {
    const f = fakeFetch(() => ({ json: {} }));
    const client = await connect(ANON, { fetch: f.fetch });
    const res = await client.callTool({ name: 'search_problems', arguments: { status: 'solved' } });
    expect(res.isError).toBe(true);
    expect(textOf(res)).toContain('LEETCODE_SESSION');
    expect(f.calls).toHaveLength(0);
  });

  it('get_company_problems anonymously shows public counts and never requests the premium list', async () => {
    const f = fakeFetch((b) => ({ json: route(b.query, b.variables) }));
    const client = await connect(ANON, { fetch: f.fetch });
    const out = textOf(await client.callTool({ name: 'get_company_problems', arguments: { company: 'Meta', timeframe: 'thirty-days' } }));
    expect(out).toContain('# Meta (`facebook`)');
    expect(out).toContain('| **Last 30 days** | 11 |');
    expect(out).toContain('Premium session');
    expect(f.calls.some((c) => c.body.query.includes('favoriteQuestionList'))).toBe(false);
    expect(f.calls.find((c) => c.body.query.includes('favoriteDetailV2') && c.body.variables.favoriteSlug === 'facebook-all')).toBeTruthy();
  });

  it('get_company_problems with Premium returns a frequency table', async () => {
    const f = fakeFetch((b) => ({
      json: route(b.query, b.variables, {
        favoriteQuestionList: {
          favoriteQuestionList: {
            totalLength: 11,
            hasMore: true,
            questions: [
              { questionFrontendId: '1', title: 'Two Sum', titleSlug: 'two-sum', difficulty: 'EASY', acRate: 0.555, paidOnly: false, frequency: 98.6, status: 'SOLVED', topicTags: [] },
            ],
          },
        },
      }),
    }));
    const client = await connect(AUTHED, { fetch: f.fetch });
    const out = textOf(await client.callTool({ name: 'get_company_problems', arguments: { company: 'google', timeframe: 'thirty-days', difficulty: 'easy', limit: 1 } }));
    expect(out).toContain('11 problems, showing 1–1 by frequency');
    expect(out).toContain('| 1 | Two Sum | two-sum | Easy | 98.6 | 55.5% | – | Solved |');
    expect(out).toContain('skip=1');
    const listCall = f.calls.find((c) => c.body.query.includes('favoriteQuestionList'))!;
    expect(listCall.body.variables).toMatchObject({
      favoriteSlug: 'google-thirty-days',
      filtersV2: { difficultyFilter: { difficulties: ['EASY'], operator: 'IS' } },
    });
    expect(listCall.headers.Cookie).toContain('LEETCODE_SESSION=sess123');
  });

  it('get_company_problems explains an empty list for a non-Premium account', async () => {
    const f = fakeFetch((b) => ({
      json: route(b.query, b.variables, {
        favoriteQuestionList: { favoriteQuestionList: { totalLength: 0, hasMore: false, questions: [] } },
        userStatus: { userStatus: { isSignedIn: true, isPremium: false, username: 'me' } },
      }),
    }));
    const client = await connect(AUTHED, { fetch: f.fetch });
    const out = textOf(await client.callTool({ name: 'get_company_problems', arguments: { company: 'Google' } }));
    expect(out).toContain('not Premium');
    // A difficulty filter must not mask the real cause.
    const filtered = textOf(await client.callTool({ name: 'get_company_problems', arguments: { company: 'Google', difficulty: 'easy' } }));
    expect(filtered).toContain('not Premium');
  });

  it('unknown company suggests close matches', async () => {
    const f = fakeFetch((b) => ({ json: route(b.query, b.variables) }));
    const client = await connect(ANON, { fetch: f.fetch });
    const res = await client.callTool({ name: 'get_company_problems', arguments: { company: 'goo' } });
    expect(res.isError).toBe(true);
    expect(textOf(res)).toContain('Google (`google`)');
  });

  it('auth_status reports an expired session', async () => {
    const f = fakeFetch(() => ({ json: { data: { userStatus: { isSignedIn: false, isPremium: null, username: '' } } } }));
    const client = await connect(AUTHED, { fetch: f.fetch });
    expect(textOf(await client.callTool({ name: 'auth_status', arguments: {} }))).toContain('expired');
  });
});
