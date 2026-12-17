import { z } from 'zod';
import { duration, table, utcDateTime } from '../util/format.js';
import { READ_ONLY, safe, type ToolContext } from './shared.js';

export function registerContestTools({ server, api }: ToolContext): void {
  server.registerTool(
    'list_contests',
    {
      title: 'List contests',
      description: 'List upcoming LeetCode weekly/biweekly contests and the most recent past contests, with start times in UTC.',
      inputSchema: {
        pastLimit: z.number().int().min(0).max(50).default(10).describe('How many past contests to include (0-50, default 10)'),
        pastPage: z.number().int().min(1).default(1).describe('Page of past contests (1 = most recent)'),
      },
      annotations: READ_ONLY,
    },
    safe(async ({ pastLimit, pastPage }) => {
      const [upcoming, past] = await Promise.all([
        api.upcomingContests(),
        pastLimit > 0 ? api.pastContests(pastPage, pastLimit) : Promise.resolve(null),
      ]);
      const row = (c: { title: string; titleSlug: string; startTime: number; duration: number }) => [
        c.title,
        utcDateTime(c.startTime),
        duration(c.duration),
        `https://leetcode.com/contest/${c.titleSlug}/`,
      ];
      const out: string[] = ['## Upcoming'];
      out.push(upcoming.length ? table(['Contest', 'Starts', 'Duration', 'Link'], upcoming.map(row)) : '_None scheduled._');
      if (past) {
        out.push(`## Past (page ${pastPage}, ${past.total} total)`);
        out.push(table(['Contest', 'Started', 'Duration', 'Link'], past.contests.map(row)));
      }
      return out.join('\n\n');
    }),
  );
}
