import { HOUR, MINUTE, msUntilNextUtcMidnight } from '../util/cache.js';
import { extractPlaygroundIds, type PlaygroundSnippet } from '../util/markdown.js';
import { LeetCodeClient, LeetCodeError } from './client.js';
import * as Q from './queries.js';
import type {
  Company,
  CompanyStat,
  CompanyStats,
  CompanyTimeframe,
  Contest,
  DailyChallenge,
  Editorial,
  ProblemDetail,
  ProblemList,
  ProblemSummary,
  SimilarQuestion,
  SolutionArticle,
  SolutionList,
  SolutionSummary,
  TagCount,
  TopicTag,
  UserProfile,
  UserStatus,
} from './types.js';
import { COMPANY_TIMEFRAMES } from './types.js';

export type DifficultyInput = 'easy' | 'medium' | 'hard';
export type SortField = 'id' | 'acceptance' | 'difficulty' | 'frequency';
export type ProblemStatusInput = 'solved' | 'attempted' | 'todo';

export interface SearchParams {
  keyword?: string;
  difficulty?: DifficultyInput;
  tags?: string[];
  category?: string;
  premium?: boolean;
  status?: ProblemStatusInput;
  sortBy?: SortField;
  order?: 'asc' | 'desc';
  limit: number;
  skip: number;
}

const SORT_FIELD: Record<SortField, string> = {
  id: 'FRONTEND_ID',
  acceptance: 'AC_RATE',
  difficulty: 'DIFFICULTY',
  frequency: 'FREQUENCY',
};

const STATUS_FILTER: Record<ProblemStatusInput, string> = {
  solved: 'AC',
  attempted: 'TRIED',
  todo: 'NOT_STARTED',
};

function titleCase(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1).toLowerCase() : s;
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw !== 'string') return raw as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Turn whatever the user typed into a title slug: a URL, a frontend ID ("739"), a slug, or a title.
 * Returns `{ id }` when an ID lookup is needed.
 */
export function parseProblemRef(input: string): { slug: string } | { id: number } {
  const trimmed = input.trim();
  const url = trimmed.match(/leetcode\.com\/problems\/([a-z0-9-]+)/i);
  if (url) return { slug: url[1]!.toLowerCase() };
  const id = trimmed.replace(/^#/, '');
  if (/^\d+$/.test(id)) return { id: Number(id) };
  const dotted = trimmed.match(/^(\d+)\.\s*\S/); // "739. Daily Temperatures"
  if (dotted) return { id: Number(dotted[1]) };
  const slug = trimmed
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return { slug };
}

/** Parse companyTagStatsV2, whose JSON shape LeetCode has changed over time. */
export function parseCompanyStats(raw: unknown): CompanyStats | null {
  const data = parseJson<unknown>(raw, null);
  if (!data || typeof data !== 'object') return null;
  const out: CompanyStats = {};
  const toStat = (e: unknown): CompanyStat | null => {
    if (!e || typeof e !== 'object') return null;
    const o = e as Record<string, unknown>;
    const name = (o.name ?? o.tagName ?? o.companyName) as string | undefined;
    if (!name) return null;
    const times = (o.timesEncountered ?? o.count ?? o.frequency) as number | undefined;
    return { name, slug: (o.slug ?? o.tagSlug) as string | undefined, timesEncountered: typeof times === 'number' ? times : undefined };
  };
  for (const [period, list] of Object.entries(data as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const stats = list.map(toStat).filter((s): s is CompanyStat => s !== null);
    if (stats.length) out[period] = stats;
  }
  return Object.keys(out).length ? out : null;
}

export class LeetCodeApi {
  constructor(readonly client: LeetCodeClient) {}

  get hasCredentials(): boolean {
    return this.client.hasCredentials;
  }

  async resolveSlug(input: string): Promise<string> {
    const ref = parseProblemRef(input);
    if ('slug' in ref) {
      if (!ref.slug) throw new LeetCodeError(`"${input}" is not a valid problem reference.`, 'not_found');
      return ref.slug;
    }
    const data = await this.client.gql<{ problemsetQuestionListV2: { questions: { questionFrontendId: string; titleSlug: string }[] } }>(
      Q.PROBLEM_BY_FRONTEND_ID,
      { filters: { filterCombineType: 'ALL', frontendIdFilter: { rangeLeft: ref.id, rangeRight: ref.id } } },
      { auth: 'none', ttlMs: 24 * HOUR },
    );
    const hit = data.problemsetQuestionListV2.questions.find((q) => Number(q.questionFrontendId) === ref.id);
    if (!hit) throw new LeetCodeError(`No LeetCode problem with ID ${ref.id}.`, 'not_found');
    return hit.titleSlug;
  }

  async daily(): Promise<DailyChallenge> {
    const data = await this.client.gql<{ activeDailyCodingChallengeQuestion: DailyChallenge }>(Q.DAILY_CHALLENGE, {}, {
      auth: 'none',
      ttlMs: 6 * HOUR,
      maxTtlMs: msUntilNextUtcMidnight(), // never serve yesterday's challenge, whatever the TTL scale
    });
    return data.activeDailyCodingChallengeQuestion;
  }

  async searchProblems(p: SearchParams): Promise<ProblemList> {
    const filters: Record<string, unknown> = {};
    if (p.keyword) filters.searchKeywords = p.keyword;
    if (p.difficulty) filters.difficulty = p.difficulty.toUpperCase();
    if (p.tags?.length) filters.tags = p.tags;
    if (p.premium !== undefined) filters.premiumOnly = p.premium;
    if (p.status) {
      if (!this.hasCredentials) {
        throw new LeetCodeError('Filtering by solved/attempted status needs your LeetCode session cookies. ' + 'Remove `status` or configure LEETCODE_SESSION and LEETCODE_CSRF_TOKEN.', 'auth');
      }
      filters.status = STATUS_FILTER[p.status];
    }
    if (p.sortBy) {
      filters.orderBy = SORT_FIELD[p.sortBy];
      filters.sortOrder = (p.order ?? (p.sortBy === 'id' ? 'asc' : 'desc')) === 'asc' ? 'ASCENDING' : 'DESCENDING';
    } else if (p.order) {
      filters.orderBy = 'FRONTEND_ID';
      filters.sortOrder = p.order === 'asc' ? 'ASCENDING' : 'DESCENDING';
    }
    const category = !p.category || p.category === 'all' ? '' : p.category;
    const data = await this.client.gql<{
      questionList: {
        totalNum: number;
        data: {
          questionFrontendId: string;
          title: string;
          titleSlug: string;
          difficulty: string;
          acRate: number;
          isPaidOnly: boolean;
          status: string | null;
          freqBar: number | null;
          topicTags: TopicTag[];
        }[];
      };
    }>(Q.PROBLEM_LIST, { categorySlug: category, limit: p.limit, skip: p.skip, filters }, { ttlMs: 30 * MINUTE });
    return {
      total: data.questionList.totalNum,
      problems: data.questionList.data.map((q) => ({
        frontendId: q.questionFrontendId,
        title: q.title,
        titleSlug: q.titleSlug,
        difficulty: q.difficulty,
        acRate: q.acRate,
        paidOnly: q.isPaidOnly,
        status: q.status,
        frequency: q.freqBar,
        topicTags: q.topicTags ?? [],
      })),
    };
  }

  async problem(slug: string): Promise<ProblemDetail> {
    const data = await this.client.gql<{ question: (Omit<ProblemDetail, 'stats' | 'similarQuestions'> & { stats: string; similarQuestions: string }) | null }>(
      Q.PROBLEM_DETAIL,
      { titleSlug: slug },
      { ttlMs: 6 * HOUR },
    );
    const q = data.question;
    if (!q) throw new LeetCodeError(`Problem "${slug}" not found. Use search_problems to find the right slug.`, 'not_found');
    return {
      ...q,
      stats: parseJson(q.stats, {}),
      similarQuestions: parseJson<SimilarQuestion[]>(q.similarQuestions, []),
      hints: q.hints ?? [],
      exampleTestcaseList: q.exampleTestcaseList ?? [],
      topicTags: q.topicTags ?? [],
    };
  }

  /** Company tags for one problem. Premium-only: returns null when unavailable rather than failing. */
  async problemCompanyStats(slug: string): Promise<CompanyStats | null> {
    if (!this.hasCredentials) return null;
    try {
      const data = await this.client.gql<{ question: { companyTagStatsV2: unknown } | null }>(Q.PROBLEM_COMPANY_STATS, { titleSlug: slug }, {
        auth: 'required',
        ttlMs: 6 * HOUR,
      });
      return parseCompanyStats(data.question?.companyTagStatsV2);
    } catch {
      return null;
    }
  }

  async editorial(slug: string): Promise<{ editorial: Editorial; playgrounds: Map<string, PlaygroundSnippet[]> }> {
    const data = await this.client.gql<{ question: Editorial | null }>(Q.EDITORIAL, { titleSlug: slug }, { ttlMs: 6 * HOUR });
    if (!data.question) throw new LeetCodeError(`Problem "${slug}" not found.`, 'not_found');
    const content = data.question.solution?.content ?? '';
    const ids = [...new Set(extractPlaygroundIds(content))];
    const entries = await Promise.all(
      ids.map(async (uuid) => {
        try {
          const pg = await this.client.gql<{ allPlaygroundCodes: PlaygroundSnippet[] | null }>(Q.PLAYGROUND_CODE, { uuid }, { ttlMs: 24 * HOUR });
          return [uuid, pg.allPlaygroundCodes ?? []] as const;
        } catch {
          return [uuid, []] as const;
        }
      }),
    );
    return { editorial: data.question, playgrounds: new Map(entries.map(([k, v]) => [k, [...v]])) };
  }

  async tags(): Promise<TagCount[]> {
    const data = await this.client.gql<{ questionTopicTags: { edges: { node: { name: string; slug: string; questionIds: number[] } }[] } }>(
      Q.TOPIC_TAGS,
      {},
      { auth: 'none', ttlMs: 24 * HOUR },
    );
    return data.questionTopicTags.edges
      .map(({ node }) => ({ name: node.name, slug: node.slug, count: node.questionIds?.length ?? 0 }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }

  async randomSlug(p: { difficulty?: DifficultyInput; tags?: string[]; category?: string; premium?: boolean }): Promise<string> {
    const filters: Record<string, unknown> = {};
    if (p.difficulty) filters.difficulty = p.difficulty.toUpperCase();
    if (p.tags?.length) filters.tags = p.tags;
    if (p.premium !== undefined) filters.premiumOnly = p.premium;
    const category = !p.category || p.category === 'all' ? '' : p.category;
    const data = await this.client.gql<{ randomQuestion: { titleSlug: string } | null }>(Q.RANDOM_PROBLEM, { categorySlug: category, filters });
    if (!data.randomQuestion) throw new LeetCodeError('No problem matches those filters.', 'not_found');
    return data.randomQuestion.titleSlug;
  }

  async solutions(p: { slug: string; orderBy: 'HOT' | 'MOST_VOTES' | 'MOST_RECENT'; tags?: string[]; query?: string; limit: number; skip: number }): Promise<SolutionList> {
    const data = await this.client.gql<{
      ugcArticleSolutionArticles: { totalNum: number; pageInfo: { hasNextPage: boolean }; edges: { node: SolutionSummary }[] } | null;
    }>(
      Q.COMMUNITY_SOLUTIONS,
      { questionSlug: p.slug, orderBy: p.orderBy, first: p.limit, skip: p.skip, userInput: p.query ?? '', tagSlugs: p.tags ?? [] },
      { auth: 'none', ttlMs: 15 * MINUTE },
    );
    const r = data.ugcArticleSolutionArticles;
    if (!r) throw new LeetCodeError(`No solutions found for "${p.slug}".`, 'not_found');
    return { totalNum: r.totalNum, hasNextPage: r.pageInfo.hasNextPage, solutions: r.edges.map((e) => e.node) };
  }

  async solution(topicId: number): Promise<SolutionArticle> {
    const data = await this.client.gql<{ ugcArticleSolutionArticle: SolutionArticle | null }>(Q.COMMUNITY_SOLUTION, { topicId: String(topicId) }, {
      auth: 'none',
      ttlMs: 1 * HOUR,
    });
    if (!data.ugcArticleSolutionArticle) throw new LeetCodeError(`No community solution with topicId ${topicId}.`, 'not_found');
    return data.ugcArticleSolutionArticle;
  }

  async user(username: string, recentLimit: number): Promise<UserProfile> {
    const data = await this.client.gql<UserProfile>(Q.USER_PROFILE, { username, recentLimit }, { auth: 'none', ttlMs: 10 * MINUTE });
    if (!data.matchedUser) throw new LeetCodeError(`LeetCode user "${username}" not found.`, 'not_found');
    return data;
  }

  async upcomingContests(): Promise<Contest[]> {
    const data = await this.client.gql<{ upcomingContests: Contest[] }>(Q.UPCOMING_CONTESTS, {}, { auth: 'none', ttlMs: 30 * MINUTE });
    return data.upcomingContests ?? [];
  }

  async pastContests(page: number, perPage: number): Promise<{ total: number; contests: Contest[] }> {
    const data = await this.client.gql<{ pastContests: { totalNum: number; data: Contest[] } }>(Q.PAST_CONTESTS, { pageNo: page, numPerPage: perPage }, {
      auth: 'none',
      ttlMs: 1 * HOUR,
    });
    return { total: data.pastContests.totalNum, contests: data.pastContests.data ?? [] };
  }

  async userStatus(): Promise<UserStatus> {
    const data = await this.client.gql<{ userStatus: UserStatus }>(Q.USER_STATUS, {}, { ttlMs: 5 * MINUTE });
    return data.userStatus;
  }

  async companies(): Promise<Company[]> {
    const data = await this.client.gql<{ companyTags: Company[] | null }>(Q.COMPANY_TAGS, {}, { auth: 'none', ttlMs: 24 * HOUR });
    return [...(data.companyTags ?? [])].sort((a, b) => b.questionCount - a.questionCount);
  }

  /** Accepts a company name ("Meta") or slug ("facebook"). */
  async resolveCompany(input: string): Promise<Company> {
    const all = await this.companies();
    const want = input.trim().toLowerCase();
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const hit =
      all.find((c) => c.slug === want) ??
      all.find((c) => c.name.toLowerCase() === want) ??
      all.find((c) => norm(c.name) === norm(want) || norm(c.slug) === norm(want));
    if (hit) return hit;
    const close = all.filter((c) => c.name.toLowerCase().includes(want) || c.slug.includes(want)).slice(0, 8);
    throw new LeetCodeError(
      close.length
        ? `Unknown company "${input}". Did you mean: ${close.map((c) => `${c.name} (\`${c.slug}\`)`).join(', ')}?`
        : `Unknown company "${input}". Use list_companies to find the right name.`,
      'not_found',
    );
  }

  /** Public: number of tagged problems per timeframe. */
  async companyTimeframeCounts(companySlug: string): Promise<Record<CompanyTimeframe, number | null>> {
    const counts = await Promise.all(
      COMPANY_TIMEFRAMES.map(async (tf) => {
        try {
          const d = await this.client.gql<{ favoriteDetailV2: { questionNumber: number } | null }>(
            Q.COMPANY_FAVORITE_DETAIL,
            { favoriteSlug: `${companySlug}-${tf}` },
            { auth: 'none', ttlMs: 6 * HOUR },
          );
          return [tf, d.favoriteDetailV2?.questionNumber ?? null] as const;
        } catch {
          return [tf, null] as const;
        }
      }),
    );
    return Object.fromEntries(counts) as Record<CompanyTimeframe, number | null>;
  }

  /** Premium: a company's problems for a timeframe, most frequent first. */
  async companyProblems(p: { companySlug: string; timeframe: CompanyTimeframe; difficulty?: DifficultyInput; limit: number; skip: number }): Promise<ProblemList & { hasMore: boolean }> {
    const filtersV2: Record<string, unknown> = { filterCombineType: 'ALL' };
    if (p.difficulty) filtersV2.difficultyFilter = { difficulties: [p.difficulty.toUpperCase()], operator: 'IS' };
    const data = await this.client.gql<{
      favoriteQuestionList: {
        totalLength: number;
        hasMore: boolean;
        questions: {
          questionFrontendId: string;
          title: string;
          titleSlug: string;
          difficulty: string;
          acRate: number | null;
          paidOnly: boolean;
          frequency: number | null;
          status: string | null;
          topicTags: TopicTag[];
        }[];
      } | null;
    }>(
      Q.COMPANY_FAVORITE_QUESTIONS,
      { favoriteSlug: `${p.companySlug}-${p.timeframe}`, filtersV2, limit: p.limit, skip: p.skip },
      { auth: 'required', ttlMs: 1 * HOUR },
    );
    const r = data.favoriteQuestionList;
    return {
      total: r?.totalLength ?? 0,
      hasMore: r?.hasMore ?? false,
      problems: (r?.questions ?? []).map(
        (q): ProblemSummary => ({
          frontendId: q.questionFrontendId,
          title: q.title,
          titleSlug: q.titleSlug,
          difficulty: titleCase(q.difficulty),
          acRate: q.acRate === null ? null : q.acRate <= 1 ? q.acRate * 100 : q.acRate,
          paidOnly: q.paidOnly,
          status: q.status,
          frequency: q.frequency,
          topicTags: q.topicTags ?? [],
        }),
      ),
    };
  }
}
