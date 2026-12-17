#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from './config.js';
import { createServer } from './server.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const { server } = createServer(config);
  await server.connect(new StdioServerTransport());
  // stdout carries the MCP protocol, so diagnostics go to stderr only.
  console.error(`leetcode-mcp running on stdio (${config.session && config.csrfToken ? 'session cookies configured' : 'anonymous'})`);
}

main().catch((err) => {
  console.error('leetcode-mcp failed to start:', err);
  process.exit(1);
});
