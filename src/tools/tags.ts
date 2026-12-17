import { z } from 'zod';
import { table } from '../util/format.js';
import { READ_ONLY, safe, type ToolContext } from './shared.js';

export function registerTagTools({ server, api }: ToolContext): void {
  server.registerTool(
    'list_tags',
    {
      title: 'List topic tags',
      description:
        'List LeetCode topic tags (Array, Dynamic Programming, Monotonic Stack, ...) with their slugs and problem counts, most common first. ' +
        'Use the slugs with search_problems or get_random_problem.',
      inputSchema: {
        query: z.string().optional().describe('Only tags whose name or slug contains this text'),
      },
      annotations: READ_ONLY,
    },
    safe(async ({ query }) => {
      let tags = await api.tags();
      if (query) {
        const q = query.toLowerCase();
        tags = tags.filter((t) => t.name.toLowerCase().includes(q) || t.slug.includes(q));
      }
      if (!tags.length) return `No tags match "${query}".`;
      return `${tags.length} topic tags.\n\n${table(['Tag', 'Slug', 'Problems'], tags.map((t) => [t.name, t.slug, t.count]))}`;
    }),
  );
}
