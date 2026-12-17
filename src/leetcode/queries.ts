/**
 * Every GraphQL document used by the server. Shapes were verified against
 * https://leetcode.com/graphql in December 2026; LeetCode changes its schema
 * without notice, so run `npm run test:live` after upgrading.
 */

export const DAILY_CHALLENGE = /* GraphQL */ `
  query dailyChallenge {
    activeDailyCodingChallengeQuestion {
      date
      link
      question {
        questionFrontendId
        title
        titleSlug
        difficulty
        acRate
        isPaidOnly
        topicTags { name slug }
      }
    }
  }
`;

/** Legacy list endpoint: the only one that supports keyword search without signing in. */
export const PROBLEM_LIST = /* GraphQL */ `
  query problemList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
    questionList(categorySlug: $categorySlug, limit: $limit, skip: $skip, filters: $filters) {
      totalNum
      data {
        questionFrontendId
        title
        titleSlug
        difficulty
        acRate
        isPaidOnly
        status
        freqBar
        topicTags { name slug }
      }
    }
  }
`;

/** V2 list, used for exact frontend-ID lookups. */
export const PROBLEM_BY_FRONTEND_ID = /* GraphQL */ `
  query problemById($filters: QuestionFilterInput) {
    problemsetQuestionListV2(filters: $filters, limit: 1, skip: 0, categorySlug: "all-code-essentials") {
      questions { questionFrontendId titleSlug title }
    }
  }
`;

export const PROBLEM_DETAIL = /* GraphQL */ `
  query problemDetail($titleSlug: String!) {
    question(titleSlug: $titleSlug) {
      questionId
      questionFrontendId
      title
      titleSlug
      content
      difficulty
      likes
      dislikes
      isPaidOnly
      categoryTitle
      stats
      hints
      exampleTestcaseList
      similarQuestions
      topicTags { name slug }
      codeSnippets { lang langSlug code }
      solution { id canSeeDetail paidOnly hasVideoSolution }
      status
    }
  }
`;

/** Requested separately so a premium-only failure never breaks the main problem query. */
export const PROBLEM_COMPANY_STATS = /* GraphQL */ `
  query problemCompanyStats($titleSlug: String!) {
    question(titleSlug: $titleSlug) {
      companyTagStatsV2
    }
  }
`;

export const EDITORIAL = /* GraphQL */ `
  query editorial($titleSlug: String!) {
    question(titleSlug: $titleSlug) {
      questionFrontendId
      title
      titleSlug
      isPaidOnly
      solution { id canSeeDetail paidOnly hasVideoSolution content }
    }
  }
`;

/** Code behind the `leetcode.com/playground/<uuid>/shared` iframes embedded in editorials. */
export const PLAYGROUND_CODE = /* GraphQL */ `
  query playgroundCode($uuid: String!) {
    allPlaygroundCodes(uuid: $uuid) { code langSlug }
  }
`;

export const TOPIC_TAGS =/* GraphQL */ `
  query topicTags {
    questionTopicTags {
      edges { node { name slug questionIds } }
    }
  }
`;

export const RANDOM_PROBLEM = /* GraphQL */ `
  query randomProblem($categorySlug: String, $filters: QuestionListFilterInput) {
    randomQuestion(categorySlug: $categorySlug, filters: $filters) { titleSlug }
  }
`;

export const COMMUNITY_SOLUTIONS = /* GraphQL */ `
  query communitySolutions(
    $questionSlug: String!
    $skip: Int
    $first: Int
    $orderBy: ArticleOrderByEnum
    $userInput: String
    $tagSlugs: [String!]
  ) {
    ugcArticleSolutionArticles(
      questionSlug: $questionSlug
      orderBy: $orderBy
      skip: $skip
      first: $first
      userInput: $userInput
      tagSlugs: $tagSlugs
    ) {
      totalNum
      pageInfo { hasNextPage }
      edges {
        node {
          title
          slug
          summary
          topicId
          hitCount
          createdAt
          author { userName }
          reactions { count reactionType }
          tags { name slug }
        }
      }
    }
  }
`;

export const COMMUNITY_SOLUTION = /* GraphQL */ `
  query communitySolution($topicId: ID!) {
    ugcArticleSolutionArticle(topicId: $topicId) {
      title
      slug
      content
      topicId
      hitCount
      createdAt
      author { userName }
      reactions { count reactionType }
      tags { name slug }
      questionSlug
      questionTitle
    }
  }
`;

export const USER_PROFILE = /* GraphQL */ `
  query userProfile($username: String!, $recentLimit: Int!) {
    allQuestionsCount { difficulty count }
    matchedUser(username: $username) {
      username
      profile { realName ranking reputation countryName company school aboutMe }
      submitStatsGlobal { acSubmissionNum { difficulty count } }
      badges { displayName }
    }
    userContestRanking(username: $username) {
      attendedContestsCount
      rating
      globalRanking
      topPercentage
      badge { name }
    }
    recentAcSubmissionList(username: $username, limit: $recentLimit) {
      title
      titleSlug
      timestamp
    }
  }
`;

export const UPCOMING_CONTESTS = /* GraphQL */ `
  query upcomingContests {
    upcomingContests { title titleSlug startTime duration }
  }
`;

export const PAST_CONTESTS = /* GraphQL */ `
  query pastContests($pageNo: Int, $numPerPage: Int) {
    pastContests(pageNo: $pageNo, numPerPage: $numPerPage) {
      totalNum
      data { title titleSlug startTime duration }
    }
  }
`;

export const USER_STATUS = /* GraphQL */ `
  query userStatus {
    userStatus { isSignedIn isPremium username }
  }
`;

export const COMPANY_TAGS = /* GraphQL */ `
  query companyTags {
    companyTags { name slug questionCount }
  }
`;

/** Public: how many problems a company favorite (e.g. `google-thirty-days`) contains. */
export const COMPANY_FAVORITE_DETAIL = /* GraphQL */ `
  query companyFavoriteDetail($favoriteSlug: String!) {
    favoriteDetailV2(favoriteSlug: $favoriteSlug) { name slug questionNumber }
  }
`;

/** Premium: the problems in a company favorite, with frequency. Returns an empty list without Premium. */
export const COMPANY_FAVORITE_QUESTIONS = /* GraphQL */ `
  query companyFavoriteQuestions($favoriteSlug: String!, $filtersV2: QuestionFilterInput, $limit: Int, $skip: Int) {
    favoriteQuestionList(
      favoriteSlug: $favoriteSlug
      filtersV2: $filtersV2
      sortBy: { sortField: FREQUENCY, sortOrder: DESCENDING }
      limit: $limit
      skip: $skip
      version: "v2"
    ) {
      totalLength
      hasMore
      questions {
        questionFrontendId
        title
        titleSlug
        difficulty
        acRate
        paidOnly
        frequency
        status
        topicTags { name slug }
      }
    }
  }
`;
