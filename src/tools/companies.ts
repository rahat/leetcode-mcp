import { z } from 'zod';
import { AUTH_HELP } from '../leetcode/client.js';
import { COMPANY_TIMEFRAMES, TIMEFRAME_LABEL } from '../leetcode/types.js';
import { problemTable, statusLabel, table } from '../util/format.js';
import { difficulty, READ_ONLY, safe, type ToolContext } from './shared.js';

export function registerCompanyTools({ server, api }: ToolContext): void {
  server.registerTool(
    'list_companies',
    {
      title: 'List companies',
      description:
        'List companies that tag LeetCode problems, with slugs and how many problems each has tagged, most tagged first. Works without login. ' +
        'Note some slugs differ from the display name (Meta → "facebook").',
      inputSchema: {
        query: z.string().optional().describe('Only companies whose name or slug contains this text'),
        limit: z.number().int().min(1).max(1000).default(50).describe('Max results (default 50)'),
      },
      annotations: READ_ONLY,
    },
    safe(async ({ query, limit }) => {
      let companies = await api.companies();
      const total = companies.length;
      if (query) {
        const q = query.toLowerCase();
        companies = companies.filter((c) => c.name.toLowerCase().includes(q) || c.slug.includes(q));
      }
      if (!companies.length) return `No companies match "${query}".`;
      const shown = companies.slice(0, limit);
      return (
        `${companies.length} companies${query ? ` matching "${query}"` : ''} (of ${total}), showing ${shown.length}.\n\n` +
        table(['Company', 'Slug', 'Tagged problems'], shown.map((c) => [c.name, c.slug, c.questionCount]))
      );
    }),
  );

  server.registerTool(
    'get_company_problems',
    {
      title: 'Company problems by frequency',
      description:
        "Get the problems a company asks, most frequent first, for a timeframe (last 30 days, 3 months, 6 months, older, or all time). " +
        'Problem counts per timeframe are public; the problem list and frequency need a LeetCode Premium session.',
      inputSchema: {
        company: z.string().min(1).describe('Company name or slug, e.g. "Google", "Meta", "facebook", "goldman-sachs"'),
        timeframe: z
          .enum(COMPANY_TIMEFRAMES)
          .default('six-months')
          .describe('thirty-days, three-months, six-months (default), more-than-six-months, or all'),
        difficulty: difficulty.optional(),
        limit: z.number().int().min(1).max(100).default(50).describe('Max results (1-100, default 50)'),
        skip: z.number().int().min(0).default(0).describe('Offset for pagination'),
      },
      annotations: READ_ONLY,
    },
    safe(async ({ company, timeframe, difficulty: diff, limit, skip }) => {
      const c = await api.resolveCompany(company);
      const counts = await api.companyTimeframeCounts(c.slug);
      const out: string[] = [`# ${c.name} (\`${c.slug}\`)`];
      out.push(
        table(
          ['Timeframe', 'Problems'],
          COMPANY_TIMEFRAMES.map((tf) => [tf === timeframe ? `**${TIMEFRAME_LABEL[tf]}**` : TIMEFRAME_LABEL[tf], counts[tf] ?? '–']),
        ),
      );

      if (!api.hasCredentials) {
        out.push(`_The problem list and frequency ranking need a Premium session._ ${AUTH_HELP}`);
        return out.join('\n\n');
      }

      const res = await api.companyProblems({ companySlug: c.slug, timeframe, difficulty: diff, limit, skip });
      if (!res.problems.length) {
        // LeetCode silently returns an empty list without Premium, so rule out session problems
        // before blaming the filters or pagination.
        const status = (counts[timeframe] ?? 0) > 0 ? await api.userStatus() : null;
        if (status && !status.isSignedIn) out.push(`_Your session has expired._ ${AUTH_HELP}`);
        else if (status && !status.isPremium) out.push('_This account is not Premium, so LeetCode hides company problem lists and frequency._');
        else if (skip > 0) out.push(`_No results at skip=${skip}; there are ${res.total} matching problems._`);
        else if (diff) out.push(`_No ${diff} problems for ${c.name} in this timeframe._`);
        else out.push('_LeetCode returned no problems for this timeframe._');
        return out.join('\n\n');
      }

      const from = skip + 1;
      const to = skip + res.problems.length;
      out.push(`## ${TIMEFRAME_LABEL[timeframe]}${diff ? `, ${diff}` : ''}: ${res.total} problems, showing ${from}–${to} by frequency`);
      out.push(problemTable(res.problems, { showFrequency: true, showStatus: res.problems.some((p) => statusLabel(p.status)) }));
      if (res.hasMore) out.push(`_More: call again with skip=${to}._`);
      return out.join('\n\n');
    }),
  );
}
