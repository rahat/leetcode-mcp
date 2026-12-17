import { z } from 'zod';
import type { Reaction } from '../leetcode/types.js';
import { problemUrl, table } from '../util/format.js';
import { decodeEscapedMarkdown, renderEditorial } from '../util/markdown.js';
import { problemRef, READ_ONLY, safe, type ToolContext } from './shared.js';

const ORDER = { hot: 'HOT', votes: 'MOST_VOTES', recent: 'MOST_RECENT' } as const;

function upvotes(reactions: Reaction[] | null | undefined): number {
  return reactions?.find((r) => r.reactionType === 'UPVOTE')?.count ?? 0;
}

export function registerSolutionTools({ server, api }: ToolContext): void {
  server.registerTool(
    'list_community_solutions',
    {
      title: 'List community solutions',
      description:
        "List community solutions for a problem, optionally filtered by language/topic tag slugs (e.g. ['java']) or search text. " +
        'Returns titles, authors, votes, views and topicId; pass a topicId to get_community_solution to read one.',
      inputSchema: {
        problem: problemRef,
        sort: z.enum(['hot', 'votes', 'recent']).default('hot').describe('hot (default), votes (most upvoted), or recent'),
        tags: z
          .array(z.string().min(1))
          .optional()
          .describe('Language or topic slugs, e.g. ["java"], ["python3"], ["cpp"], ["dynamic-programming"]'),
        query: z.string().optional().describe('Search text within solutions'),
        limit: z.number().int().min(1).max(50).default(15).describe('Max results (1-50, default 15)'),
        skip: z.number().int().min(0).default(0).describe('Offset for pagination'),
      },
      annotations: READ_ONLY,
    },
    safe(async ({ problem, sort, tags, query, limit, skip }) => {
      const slug = await api.resolveSlug(problem);
      const res = await api.solutions({ slug, orderBy: ORDER[sort], tags, query, limit, skip });
      if (!res.solutions.length) return `No community solutions found for \`${slug}\` with those filters.`;
      const rows = res.solutions.map((s) => [
        s.topicId,
        s.title,
        s.author?.userName ?? '–',
        upvotes(s.reactions),
        s.hitCount,
        s.tags
          .map((t) => t.slug)
          .slice(0, 6)
          .join(', '),
        s.createdAt?.slice(0, 10),
      ]);
      const more = res.hasNextPage ? `\n\n_More: call again with skip=${skip + res.solutions.length}._` : '';
      return (
        `**${res.totalNum}** community solutions for \`${slug}\` (sorted by ${sort}).\n\n` +
        table(['topicId', 'Title', 'Author', 'Upvotes', 'Views', 'Tags', 'Posted'], rows) +
        more
      );
    }),
  );

  server.registerTool(
    'get_community_solution',
    {
      title: 'Get community solution',
      description: 'Read the full text (Markdown with code) of one community solution, by the topicId returned from list_community_solutions.',
      inputSchema: {
        topicId: z.number().int().positive().describe('topicId from list_community_solutions'),
      },
      annotations: READ_ONLY,
    },
    safe(async ({ topicId }) => {
      const s = await api.solution(topicId);
      const head = [
        `# ${s.title}`,
        [
          `**Author:** ${s.author?.userName ?? '–'}`,
          `**Upvotes:** ${upvotes(s.reactions)}`,
          `**Views:** ${s.hitCount}`,
          `**Posted:** ${s.createdAt?.slice(0, 10) ?? '–'}`,
        ].join(' · '),
      ];
      if (s.questionSlug) head.push(`**Problem:** ${s.questionTitle ?? s.questionSlug} (${problemUrl(s.questionSlug)})`);
      if (s.questionSlug && s.slug) head.push(`**Link:** https://leetcode.com/problems/${s.questionSlug}/solutions/${s.topicId}/${s.slug}/`);
      return `${head.join('\n\n')}\n\n---\n\n${decodeEscapedMarkdown(s.content)}`;
    }),
  );

  server.registerTool(
    'get_editorial',
    {
      title: 'Get official editorial',
      description:
        "Read LeetCode's official editorial for a problem, with each approach's code in one language. " +
        'Free editorials work without login; Premium editorials need a Premium session.',
      inputSchema: {
        problem: problemRef,
        language: z
          .string()
          .optional()
          .describe('Language slug for the code, e.g. "java", "python3", "cpp", or "all" (default python3, else the first available)'),
      },
      annotations: READ_ONLY,
    },
    safe(async ({ problem, language }) => {
      const slug = await api.resolveSlug(problem);
      const { editorial, playgrounds } = await api.editorial(slug);
      const title = `${editorial.questionFrontendId}. ${editorial.title}`;
      const sol = editorial.solution;
      if (!sol) return `No official editorial exists for ${title}. Try list_community_solutions.`;
      if (!sol.canSeeDetail || !sol.content) {
        const why = api.hasCredentials
          ? 'Your session cannot view it (it needs LeetCode Premium, or the cookies have expired; run auth_status).'
          : 'It is Premium-only. Configure a Premium session (LEETCODE_SESSION / LEETCODE_CSRF_TOKEN) to read it.';
        return `The editorial for ${title} is locked. ${why}\n\nTry list_community_solutions instead.`;
      }
      return `# Editorial: ${title}\n\n${problemUrl(slug)}editorial/\n\n${renderEditorial(sol.content, playgrounds, language)}`;
    }),
  );
}
