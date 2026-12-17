# leetcode-mcp

A read-only [MCP](https://modelcontextprotocol.io) server that gives Claude (or any MCP client) **live** LeetCode data: problems and statements, topic tags, the daily challenge, community solutions, official editorials, user profiles, contests, and, with a Premium session, **company frequency**.

It does not submit or run code. Use a LeetCode editor extension for that.

Most features work **without logging in**. A LeetCode session adds your solved status, and a Premium session adds company frequency lists, the "asked by" companies on each problem, and Premium editorials (see [What needs a login](#what-needs-a-login)).

> **Unofficial.** This project is not affiliated with or endorsed by LeetCode. It uses LeetCode's undocumented web GraphQL API, which can change or break at any time. Problem statements, editorials and solutions it returns belong to LeetCode and their authors; use it for personal study and within [LeetCode's terms](https://leetcode.com/terms/).

## Tools

### Problems

| Tool | What it does |
|---|---|
| `get_daily_challenge` | Today's daily problem (rotates at 00:00 UTC): title, difficulty, acceptance, topics, link. `includeProblem: true` adds the full statement, and `language` adds starter code. |
| `search_problems` | Search the live problem set by `keyword` (title text or problem number), `difficulty`, topic `tags`, `category` (algorithms, database, shell, concurrency, javascript, pandas) and `premium` (free or Premium only). Sort by `id`, `acceptance`, `difficulty` or `frequency`. `sortBy: "id", order: "desc"` lists the newest problems. Paginate with `limit` (up to 100) and `skip`. Logged in: filter by `status` (solved, attempted, todo) and see a status column. |
| `get_problem` | The full problem: statement as Markdown (examples, constraints, images, `10^5`-style exponents), hints, example test inputs, similar problems, likes/dislikes and acceptance stats. `language` adds that language's starter code, and `allLanguages` adds all of them. Logged in: your solved status. Premium: which companies asked it and how often, grouped into 0–3 months, 3–6 months ago and 6+ months ago. |
| `get_random_problem` | A random problem matching optional `difficulty`, `tags`, `category` and `premium` filters, returned with its full statement. |
| `list_tags` | Every topic tag with its slug and problem count, most common first. `query` narrows the list. Use the slugs with `search_problems` and `get_random_problem`. |

### Solutions

| Tool | What it does |
|---|---|
| `list_community_solutions` | Community solutions for a problem, sorted `hot`, `votes` or `recent`. Filter by language or topic slugs (`["java"]`, `["python3"]`, `["dynamic-programming"]`) or by search text. Shows title, author, upvotes, views, tags, post date and the `topicId` used to open one. |
| `get_community_solution` | The full text and code of one community solution, by `topicId`. |
| `get_editorial` | LeetCode's official editorial with each approach's code inlined in one language: `language` (default Python, or `all`). Videos and slideshows become short notes, and code viewers are replaced by the actual code. Free editorials work anonymously. Premium editorials need a Premium session; without one you get a clear "locked" message. |

### Companies

| Tool | What it does |
|---|---|
| `list_companies` | All companies that tag LeetCode problems (about 1,000), with slugs and tagged-problem counts, most tagged first. Works without login. |
| `get_company_problems` | For a company, the number of problems it asked in the last 30 days, 3 months and 6 months, more than 6 months ago, and all time (public). **Premium:** the problems for a `timeframe`, ranked by frequency, with acceptance, tags and your solved status, filterable by `difficulty` and paginated. Company names are matched by name or slug, ignoring case and punctuation ("Meta" finds `facebook`, "goldman sachs" finds `goldman-sachs`); an unknown name lists companies that contain it. An empty list comes with the reason: no Premium, an expired session, or no matches. |

### People, contests and session

| Tool | What it does |
|---|---|
| `get_user_profile` | Any user's public profile: solved counts by difficulty (out of the total), global rank, country/company/school, contest rating, global ranking and top %, badges, and recent accepted submissions. |
| `list_contests` | Upcoming weekly and biweekly contests, plus past contests with paging. Start times are in UTC, with duration and link. |
| `auth_status` | Whether session cookies are configured, still valid, and Premium, with setup instructions if not. |

### Referring to problems

Any tool that takes a `problem` accepts a slug (`two-sum`), a number (`1` or `#1`), a title (`Two Sum`), a list-style name (`739. Daily Temperatures`) or a URL (`https://leetcode.com/problems/two-sum/description/`).

### Example prompts

- "What's today's LeetCode daily? Show me the problem with a Java template."
- "Find medium monotonic-stack problems I haven't solved yet."
- "What are the newest LeetCode problems?"
- "Which Google problems were asked most often in the last 30 days? Mediums only."
- "Show the top-voted Python solutions for problem 42, then open the best one."
- "Walk me through the official editorial for Trapping Rain Water in C++."
- "How many Meta problems were tagged in the last 3 months vs all time?"
- "Show the solved counts and contest rating for LeetCode user <username>."

## Install

Requires Node.js 22.12+ and git. Nothing is published to npm: `npx` installs straight from GitHub and builds it on first run (about 10 s), then reuses its cache.

### Claude Code

```sh
claude mcp add leetcode -- npx -y github:rahat/leetcode-mcp
```

With a session (optional, see below):

```sh
claude mcp add leetcode \
  -e LEETCODE_SESSION=<value> \
  -e LEETCODE_CSRF_TOKEN=<value> \
  -- npx -y github:rahat/leetcode-mcp
```

On native Windows (not WSL), wrap the command in `cmd /c`:

```sh
claude mcp add leetcode -- cmd /c npx -y github:rahat/leetcode-mcp
```

### Claude Desktop / other clients

```json
{
  "mcpServers": {
    "leetcode": {
      "command": "npx",
      "args": ["-y", "github:rahat/leetcode-mcp"],
      "env": {
        "LEETCODE_SESSION": "",
        "LEETCODE_CSRF_TOKEN": ""
      }
    }
  }
}
```

On Windows use `"command": "cmd"` and `"args": ["/c", "npx", "-y", "github:rahat/leetcode-mcp"]`.

### Pinning a version

`github:rahat/leetcode-mcp` tracks the default branch. To pin, append a tag or commit: `github:rahat/leetcode-mcp#v0.1.0`. To pick up new commits on the unpinned form, delete npx's cache folder: `~/.npm/_npx` on macOS/Linux, `%LocalAppData%\npm-cache\_npx` on Windows.

### From a local clone (faster startup, no network on launch)

```sh
git clone https://github.com/rahat/leetcode-mcp.git
cd leetcode-mcp
npm install        # also builds dist/
npm install -g .   # puts a `leetcode-mcp` command on your PATH
```

Then configure the client with just the command, with no path needed: `claude mcp add leetcode -- leetcode-mcp` (Windows: `-- cmd /c leetcode-mcp`). `npm install -g .` links to the clone, so `git pull && npm install` updates it in place.

## What needs a login

| Feature | Anonymous | Any LeetCode account | Premium |
|---|---|---|---|
| Problems, search, tags, daily, random, contests, profiles | ✓ | ✓ | ✓ |
| Community solutions, free editorials | ✓ | ✓ | ✓ |
| Company list and per-timeframe problem counts | ✓ | ✓ | ✓ |
| Your solved/attempted status, `status` filter in search | | ✓ | ✓ |
| Company problem lists ranked by frequency | | | ✓ |
| "Asked by" companies on `get_problem` | | | ✓ |
| Premium editorials and Premium problem statements | | | ✓ |

### Setting up the session

1. Sign in at https://leetcode.com in your browser.
2. Open DevTools → **Application** (Chrome/Edge) or **Storage** (Firefox) → **Cookies** → `https://leetcode.com`.
3. Copy the values of `LEETCODE_SESSION` and `csrftoken` into `LEETCODE_SESSION` and `LEETCODE_CSRF_TOKEN` in your MCP config. Values pasted with surrounding quotes, a `name=` prefix or a trailing `; Path=/` are cleaned up automatically.
4. Restart the MCP server and run `auth_status` to confirm.

The session cookie lasts about two weeks. When it expires, tools say so and `auth_status` reports "Session invalid or expired". Treat these values like a password: they grant access to your LeetCode account and contain your email address. Signing out of leetcode.com invalidates them.

## Configuration

| Env var | Default | Meaning |
|---|---|---|
| `LEETCODE_SESSION` | – | Session cookie (optional) |
| `LEETCODE_CSRF_TOKEN` | – | `csrftoken` cookie (optional) |
| `LEETCODE_CACHE_TTL_SCALE` | `1` | Multiplies all cache lifetimes; `0` disables caching |

### Freshness and reliability

- **Caching:** responses are cached in memory only, for short periods: community solution lists 15 min, problem lists 30 min, individual community solutions 1 h, problem details and editorials 6 h, tags and company lists 24 h, and the daily challenge until the next UTC rollover. Random problems are never cached. Logged-in and anonymous responses are cached separately, and responses that came back with errors are never cached. `LEETCODE_CACHE_TTL_SCALE` scales every lifetime; `0` turns caching off.
- **Politeness:** at most 2 requests to LeetCode run at once, and identical requests in flight are shared.
- **Retries:** network errors, 429s and 5xx responses are retried up to 3 times with exponential backoff. A `Retry-After` of 30 s or less is honoured. A longer one is reported straight away instead of stalling the tool call. Each tool call's LeetCode request, retries included, gets at most 45 s, so it finishes inside MCP clients' usual 60 s call timeout.
- **Errors:** sign-in required, expired session, Cloudflare blocks, unknown problems or companies, and empty or malformed responses all come back as short, readable tool errors, never crashes.
- **Output:** compact Markdown with tables for lists. Code from editorials and solutions is never altered by formatting. Responses are capped at about 60,000 characters to protect the model's context.

## Development

```sh
npm run dev          # run from source with tsx
npm test             # unit tests (mocked LeetCode); live tests are skipped
npm run test:live    # smoke tests against leetcode.com (+ Premium tests if cookies are set)
npm run typecheck    # src + tests
npx @modelcontextprotocol/inspector node dist/index.js
```

`package.json` sets `"private": true`, so an accidental `npm publish` is refused; the project is distributed from GitHub (see [Install](#install)).

LeetCode's GraphQL API is undocumented and changes without notice. All queries are in `src/leetcode/queries.ts`. If a tool starts failing, run `npm run test:live` to find which one.

### Layout

```
src/index.ts              stdio entry point
src/server.ts             builds the McpServer and registers tools
src/config.ts             env parsing
src/leetcode/client.ts    GraphQL transport: auth headers, retry, cache, concurrency
src/leetcode/queries.ts   every GraphQL document
src/leetcode/api.ts       typed data access + normalisation
src/tools/*.ts            MCP tool definitions and Markdown output
src/util/                 cache, Markdown conversion, table formatting
```

The unit-test fixtures in `test/fixtures/` are synthetic and only imitate LeetCode's response formats. They contain no LeetCode or user-authored content.

## License

[MIT](LICENSE)
