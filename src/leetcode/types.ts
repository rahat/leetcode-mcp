export interface TopicTag {
  name: string;
  slug: string;
}

export type Difficulty = 'Easy' | 'Medium' | 'Hard';

/** Normalised problem row used across list tools. acRate is a percentage (0–100). */
export interface ProblemSummary {
  frontendId: string;
  title: string;
  titleSlug: string;
  difficulty: string;
  acRate: number | null;
  paidOnly: boolean;
  status: string | null;
  frequency: number | null;
  topicTags: TopicTag[];
}

export interface ProblemList {
  total: number;
  problems: ProblemSummary[];
}

export interface DailyChallenge {
  date: string;
  link: string;
  question: {
    questionFrontendId: string;
    title: string;
    titleSlug: string;
    difficulty: string;
    acRate: number;
    isPaidOnly: boolean;
    topicTags: TopicTag[];
  };
}

export interface CodeSnippet {
  lang: string;
  langSlug: string;
  code: string;
}

export interface SimilarQuestion {
  title: string;
  titleSlug: string;
  difficulty: string;
}

export interface ProblemStats {
  totalAccepted?: string;
  totalSubmission?: string;
  acRate?: string;
}

export interface ProblemDetail {
  questionId: string;
  questionFrontendId: string;
  title: string;
  titleSlug: string;
  content: string | null;
  difficulty: string;
  likes: number;
  dislikes: number;
  isPaidOnly: boolean;
  categoryTitle: string | null;
  stats: ProblemStats;
  hints: string[];
  exampleTestcaseList: string[];
  similarQuestions: SimilarQuestion[];
  topicTags: TopicTag[];
  codeSnippets: CodeSnippet[] | null;
  solution: { id: string; canSeeDetail: boolean; paidOnly: boolean; hasVideoSolution: boolean } | null;
  status: string | null;
}

export interface CompanyStat {
  name: string;
  slug?: string;
  timesEncountered?: number;
}

/** Company stats keyed by LeetCode's own period label (format varies; parsed tolerantly). */
export type CompanyStats = Record<string, CompanyStat[]>;

export interface Editorial {
  questionFrontendId: string;
  title: string;
  titleSlug: string;
  isPaidOnly: boolean;
  solution: { id: string; canSeeDetail: boolean; paidOnly: boolean; hasVideoSolution: boolean; content: string | null } | null;
}

export interface TagCount {
  name: string;
  slug: string;
  count: number;
}

export interface Reaction {
  count: number;
  reactionType: string;
}

export interface SolutionSummary {
  title: string;
  slug: string;
  summary: string;
  topicId: number;
  hitCount: number;
  createdAt: string;
  author: { userName: string } | null;
  reactions: Reaction[];
  tags: TopicTag[];
}

export interface SolutionList {
  totalNum: number;
  hasNextPage: boolean;
  solutions: SolutionSummary[];
}

export interface SolutionArticle extends Omit<SolutionSummary, 'summary'> {
  content: string;
  questionSlug: string | null;
  questionTitle: string | null;
}

export interface UserProfile {
  allQuestionsCount: { difficulty: string; count: number }[];
  matchedUser: {
    username: string;
    profile: {
      realName: string | null;
      ranking: number | null;
      reputation: number | null;
      countryName: string | null;
      company: string | null;
      school: string | null;
      aboutMe: string | null;
    };
    submitStatsGlobal: { acSubmissionNum: { difficulty: string; count: number }[] };
    badges: { displayName: string }[];
  } | null;
  userContestRanking: {
    attendedContestsCount: number;
    rating: number;
    globalRanking: number;
    topPercentage: number | null;
    badge: { name: string } | null;
  } | null;
  recentAcSubmissionList: { title: string; titleSlug: string; timestamp: string }[] | null;
}

export interface Contest {
  title: string;
  titleSlug: string;
  startTime: number;
  duration: number;
}

export interface UserStatus {
  isSignedIn: boolean;
  isPremium: boolean | null;
  username: string;
}

export interface Company {
  name: string;
  slug: string;
  questionCount: number;
}

export const COMPANY_TIMEFRAMES = ['thirty-days', 'three-months', 'six-months', 'more-than-six-months', 'all'] as const;
export type CompanyTimeframe = (typeof COMPANY_TIMEFRAMES)[number];

export const TIMEFRAME_LABEL: Record<CompanyTimeframe, string> = {
  'thirty-days': 'Last 30 days',
  'three-months': 'Last 3 months',
  'six-months': 'Last 6 months',
  'more-than-six-months': 'More than 6 months ago',
  all: 'All time',
};
