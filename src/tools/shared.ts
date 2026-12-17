import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { LeetCodeApi } from '../leetcode/api.js';
import { LeetCodeError } from '../leetcode/client.js';
import { truncate } from '../util/format.js';

export interface ToolContext {
  server: McpServer;
  api: LeetCodeApi;
}

export const READ_ONLY: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

export function text(body: string): CallToolResult {
  return { content: [{ type: 'text', text: truncate(body) }] };
}

export function errorResult(err: unknown): CallToolResult {
  const message =
    err instanceof LeetCodeError ? err.message : err instanceof Error ? `Unexpected error: ${err.message}` : `Unexpected error: ${String(err)}`;
  return { isError: true, content: [{ type: 'text', text: message }] };
}

/** Wrap a handler so failures become readable tool errors instead of protocol errors. */
export function safe<A>(fn: (args: A) => Promise<string>): (args: A) => Promise<CallToolResult> {
  return async (args: A) => {
    try {
      return text(await fn(args));
    } catch (err) {
      return errorResult(err);
    }
  };
}

export const problemRef = z
  .string()
  .min(1)
  .describe('Problem slug ("two-sum"), frontend ID ("1" or "#1"), title ("Two Sum"), or a leetcode.com/problems/... URL');

export const difficulty = z.enum(['easy', 'medium', 'hard']).describe('Difficulty filter');

export const tagSlugs = z
  .array(z.string().min(1))
  .describe('Topic tag slugs, e.g. ["stack", "monotonic-stack"]. All must match. Use list_tags for valid slugs.');

export const category = z
  .enum(['all', 'algorithms', 'database', 'shell', 'concurrency', 'javascript', 'pandas'])
  .describe('Problem category (default: all)');
