import { z } from 'zod';
import { table, utcDateTime } from '../util/format.js';
import { READ_ONLY, safe, type ToolContext } from './shared.js';

export function registerUserTools({ server, api }: ToolContext): void {
  server.registerTool(
    'get_user_profile',
    {
      title: 'User profile',
      description: "Get a LeetCode user's public profile: solved counts by difficulty, global ranking, contest rating and recent accepted submissions.",
      inputSchema: {
        username: z.string().min(1).describe('LeetCode username'),
        recentLimit: z.number().int().min(0).max(20).default(10).describe('How many recent accepted submissions to list (0-20, default 10)'),
      },
      annotations: READ_ONLY,
    },
    safe(async ({ username, recentLimit }) => {
      const data = await api.user(username.trim(), recentLimit);
      const u = data.matchedUser!;
      const totals = new Map(data.allQuestionsCount.map((c) => [c.difficulty, c.count]));
      const out: string[] = [`# ${u.username}${u.profile.realName ? ` (${u.profile.realName})` : ''}`];
      const meta = [
        u.profile.ranking ? `**Global rank:** ${u.profile.ranking.toLocaleString('en-US')}` : null,
        u.profile.countryName ? `**Country:** ${u.profile.countryName}` : null,
        u.profile.company ? `**Company:** ${u.profile.company}` : null,
        u.profile.school ? `**School:** ${u.profile.school}` : null,
        `**Profile:** https://leetcode.com/u/${u.username}/`,
      ].filter(Boolean);
      out.push(meta.join(' · '));

      out.push('## Solved');
      out.push(
        table(
          ['Difficulty', 'Solved', 'Total'],
          u.submitStatsGlobal.acSubmissionNum.map((s) => [s.difficulty, s.count, totals.get(s.difficulty) ?? '–']),
        ),
      );

      const c = data.userContestRanking;
      if (c) {
        out.push('## Contests');
        out.push(
          [
            `**Rating:** ${Math.round(c.rating)}`,
            `**Attended:** ${c.attendedContestsCount}`,
            `**Global ranking:** ${c.globalRanking.toLocaleString('en-US')}`,
            c.topPercentage !== null ? `**Top:** ${c.topPercentage}%` : null,
            c.badge ? `**Badge:** ${c.badge.name}` : null,
          ]
            .filter(Boolean)
            .join(' · '),
        );
      }

      if (u.badges?.length) out.push(`**Badges:** ${u.badges.map((b) => b.displayName).join(', ')}`);

      const recent = data.recentAcSubmissionList ?? [];
      if (recent.length) {
        out.push('## Recent accepted submissions');
        out.push(table(['When', 'Problem', 'Slug'], recent.map((r) => [utcDateTime(Number(r.timestamp)), r.title, r.titleSlug])));
      }
      return out.join('\n\n');
    }),
  );
}
