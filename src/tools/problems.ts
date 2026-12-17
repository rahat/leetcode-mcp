import { z } from 'zod';
import type { CompanyStats, ProblemDetail } from '../leetcode/types.js';
import { pct, problemTable, problemUrl, statusLabel, tagList } from '../util/format.js';
import { fenceLang, htmlToMarkdown } from '../util/markdown.js';
import { category, difficulty, problemRef, READ_ONLY, safe, tagSlugs, type ToolContext } from './shared.js';

export interface FormatProblemOptions {
  language?: string;
  allSnippets?: boolean;
  companyStats?: CompanyStats | null;
}

/** companyTagStatsV2 buckets are disjoint (a company appears in only its most recent one). */
const PERIOD_LABEL: Record<string, string> = {
  three_months: '0–3 months',
  six_months: '3–6 months ago',
  more_than_six_months: '6+ months ago',
};
const PERIOD_ORDER = Object.keys(PERIOD_LABEL);

function periodLabel(key: string): string {
  return PERIOD_LABEL[key] ?? key.replace(/[_-]+/g, ' ');
}

export function formatCompanyStats(stats: CompanyStats): string {
  const lines: string[] = [];
  const rank = (k: string) => (PERIOD_ORDER.includes(k) ? PERIOD_ORDER.indexOf(k) : PERIOD_ORDER.length);
  const periods = Object.entries(stats).sort(([a], [b]) => rank(a) - rank(b));
  for (const [key, list] of periods) {
    const period = periodLabel(key);
    const items = [...list]
      .sort((a, b) => (b.timesEncountered ?? 0) - (a.timesEncountered ?? 0))
      .map((c) => (c.timesEncountered !== undefined ? `${c.name} (${c.timesEncountered})` : c.name));
    lines.push(`- **${period}**: ${items.join(', ')}`);
  }
  return lines.join('\n');
}

export function formatProblem(p: ProblemDetail, opts: FormatProblemOptions = {}): string {
  const out: string[] = [];
  out.push(`# ${p.questionFrontendId}. ${p.title}${p.isPaidOnly ? ' 🔒 (Premium)' : ''}`);
  const meta = [
    `**Difficulty:** ${p.difficulty}`,
    `**Acceptance:** ${p.stats.acRate ?? '–'}${p.stats.totalAccepted ? ` (${p.stats.totalAccepted} / ${p.stats.totalSubmission})` : ''}`,
    `**Likes:** ${p.likes} · **Dislikes:** ${p.dislikes}`,
  ];
  if (p.categoryTitle && p.categoryTitle !== 'Algorithms') meta.push(`**Category:** ${p.categoryTitle}`);
  const status = statusLabel(p.status);
  if (status) meta.push(`**Your status:** ${status}`);
  out.push(meta.join(' · '));
  out.push(`**Link:** ${problemUrl(p.titleSlug)} · **Slug:** \`${p.titleSlug}\``);
  if (p.topicTags.length) out.push(`**Topics:** ${tagList(p.topicTags, 50)}`);

  out.push('## Description');
  out.push(p.content ? htmlToMarkdown(p.content) : '_Statement not available (Premium problem; configure a Premium session to view it)._');

  if (p.hints.length) {
    out.push('## Hints');
    out.push(p.hints.map((h, i) => `${i + 1}. ${htmlToMarkdown(h).replace(/\n+/g, ' ')}`).join('\n'));
  }

  if (p.exampleTestcaseList.length) {
    out.push('## Example test case input');
    out.push('```\n' + p.exampleTestcaseList.join('\n---\n') + '\n```');
  }

  if (p.similarQuestions.length) {
    out.push('## Similar problems');
    out.push(p.similarQuestions.map((s) => `- ${s.title} (\`${s.titleSlug}\`, ${s.difficulty})`).join('\n'));
  }

  if (opts.companyStats) {
    out.push('## Companies (times encountered)');
    out.push(formatCompanyStats(opts.companyStats));
  }

  const snippets = p.codeSnippets ?? [];
  if (snippets.length) {
    const want = opts.language?.toLowerCase();
    const chosen = opts.allSnippets
      ? snippets
      : want
        ? snippets.filter((s) => s.langSlug.toLowerCase() === want || s.lang.toLowerCase() === want || fenceLang(s.langSlug) === want)
        : [];
    if (chosen.length) {
      out.push('## Code template');
      for (const s of chosen) out.push(`**${s.lang}**\n\`\`\`${fenceLang(s.langSlug)}\n${s.code.trimEnd()}\n\`\`\``);
    } else if (want) {
      out.push(`_No code template for "${opts.language}". Available: ${snippets.map((s) => s.langSlug).join(', ')}_`);
    }
  }

  if (p.solution) {
    out.push(
      `_Official editorial available${p.solution.paidOnly ? ' (Premium)' : ''}${p.solution.hasVideoSolution ? ', with video' : ''}. Use get_editorial to read it._`,
    );
  }
  return out.join('\n\n');
}

export function registerProblemTools({ server, api }: ToolContext): void {
  server.registerTool(
    'get_daily_challenge',
    {
      title: 'Daily challenge',
      description: "Get today's LeetCode daily coding challenge (rotates at 00:00 UTC). Set includeProblem to also return the full statement.",
      inputSchema: {
        includeProblem: z.boolean().optional().describe('Also return the full problem statement (default false)'),
        language: z.string().optional().describe('If includeProblem, include the code template for this language slug, e.g. "java", "python3", "cpp"'),
      },
      annotations: READ_ONLY,
    },
    safe(async ({ includeProblem, language }) => {
      const d = await api.daily();
      const q = d.question;
      const header = [
        `# Daily challenge, ${d.date}`,
        `**${q.questionFrontendId}. ${q.title}**${q.isPaidOnly ? ' 🔒' : ''} · ${q.difficulty} · acceptance ${pct(q.acRate)}`,
        `**Topics:** ${tagList(q.topicTags, 50) || '–'}`,
        `**Link:** https://leetcode.com${d.link} · **Slug:** \`${q.titleSlug}\``,
      ].join('\n\n');
      if (!includeProblem) return header;
      const [detail, companyStats] = await Promise.all([api.problem(q.titleSlug), api.problemCompanyStats(q.titleSlug)]);
      return `${header}\n\n---\n\n${formatProblem(detail, { language, companyStats })}`;
    }),
  );

  server.registerTool(
    'search_problems',
    {
      title: 'Search problems',
      description:
        'Search and filter the live LeetCode problem set by keyword (title or ID), difficulty, topic tags, category and premium status. ' +
        'Use sortBy "id" with order "desc" to see the newest problems. Returns a table of problems with slug, difficulty, acceptance and tags.',
      inputSchema: {
        keyword: z.string().optional().describe('Text to match in the title, or a problem number'),
        difficulty: difficulty.optional(),
        tags: tagSlugs.optional(),
        category: category.optional(),
        premium: z.boolean().optional().describe('true: only Premium problems; false: only free problems; omit for both'),
        status: z
          .enum(['solved', 'attempted', 'todo'])
          .optional()
          .describe('Filter by your own progress (needs session cookies)'),
        sortBy: z.enum(['id', 'acceptance', 'difficulty', 'frequency']).optional().describe('Sort field (default: id ascending)'),
        order: z.enum(['asc', 'desc']).optional().describe('Sort order. Default asc for id, desc otherwise'),
        limit: z.number().int().min(1).max(100).default(50).describe('Max results (1-100, default 50)'),
        skip: z.number().int().min(0).default(0).describe('Offset for pagination'),
      },
      annotations: READ_ONLY,
    },
    safe(async (args) => {
      const res = await api.searchProblems(args);
      if (!res.problems.length) return `No problems match (total ${res.total}).`;
      const from = args.skip + 1;
      const to = args.skip + res.problems.length;
      const showStatus = api.hasCredentials && res.problems.some((p) => statusLabel(p.status));
      const showFrequency = res.problems.some((p) => p.frequency !== null && p.frequency !== undefined);
      const more = to < res.total ? `\n\n_More results: call again with skip=${to}._` : '';
      return `**${res.total}** matching problems, showing ${from}–${to}.\n\n${problemTable(res.problems, { showStatus, showFrequency })}${more}`;
    }),
  );

  server.registerTool(
    'get_problem',
    {
      title: 'Get problem',
      description:
        'Get a LeetCode problem: statement (Markdown), constraints, examples, hints, topics, similar problems, stats and optionally the code template. ' +
        'With a Premium session it also includes which companies asked it.',
      inputSchema: {
        problem: problemRef,
        language: z.string().optional().describe('Include the starter code template for this language slug, e.g. "java", "python3", "cpp", "javascript"'),
        allLanguages: z.boolean().optional().describe('Include starter code for every language (verbose)'),
      },
      annotations: READ_ONLY,
    },
    safe(async ({ problem, language, allLanguages }) => {
      const slug = await api.resolveSlug(problem);
      const [detail, companyStats] = await Promise.all([api.problem(slug), api.problemCompanyStats(slug)]);
      return formatProblem(detail, { language, allSnippets: allLanguages, companyStats });
    }),
  );

  server.registerTool(
    'get_random_problem',
    {
      title: 'Random problem',
      description: 'Pick a random LeetCode problem, optionally filtered by difficulty, tags, category and premium status, and return its full statement.',
      inputSchema: {
        difficulty: difficulty.optional(),
        tags: tagSlugs.optional(),
        category: category.optional(),
        premium: z.boolean().optional().describe('false to only pick free problems'),
        language: z.string().optional().describe('Include the code template for this language slug'),
      },
      annotations: { ...READ_ONLY, idempotentHint: false },
    },
    safe(async ({ language, ...filters }) => {
      const slug = await api.randomSlug(filters);
      const [detail, companyStats] = await Promise.all([api.problem(slug), api.problemCompanyStats(slug)]);
      return formatProblem(detail, { language, companyStats });
    }),
  );
}
