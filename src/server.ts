import { createRequire } from 'node:module';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Config } from './config.js';
import { LeetCodeApi } from './leetcode/api.js';
import { LeetCodeClient, type ClientDeps } from './leetcode/client.js';
import { registerAuthTools } from './tools/auth.js';
import { registerCompanyTools } from './tools/companies.js';
import { registerContestTools } from './tools/contests.js';
import { registerProblemTools } from './tools/problems.js';
import { registerSolutionTools } from './tools/solutions.js';
import { registerTagTools } from './tools/tags.js';
import { registerUserTools } from './tools/users.js';

// package.json sits one level above both src/ (dev) and dist/ (built), so this works in either.
const pkg = createRequire(import.meta.url)('../package.json') as { version: string };

export const SERVER_NAME = 'leetcode';
export const SERVER_VERSION = pkg.version;

export function createServer(config: Config, deps: ClientDeps = {}): { server: McpServer; api: LeetCodeApi } {
  const api = new LeetCodeApi(new LeetCodeClient(config, deps));
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        'Read-only access to live leetcode.com data. Problems can be referenced by slug, frontend ID, title or URL. ' +
        'Use search_problems / list_tags to explore, get_problem for statements, list_community_solutions + get_community_solution ' +
        'or get_editorial for solutions, and list_companies / get_company_problems for company frequency (Premium session required ' +
        'for the frequency lists). This server cannot submit or run code.',
    },
  );
  const ctx = { server, api };
  registerProblemTools(ctx);
  registerTagTools(ctx);
  registerSolutionTools(ctx);
  registerCompanyTools(ctx);
  registerUserTools(ctx);
  registerContestTools(ctx);
  registerAuthTools(ctx);
  return { server, api };
}
