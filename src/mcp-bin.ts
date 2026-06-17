#!/usr/bin/env node
// Dedicated entry point so an agent host can launch the MCP server with a single
// command (`qa-runner-mcp`) instead of `qa-runner mcp`. Equivalent behaviour.
import { startMcpServer } from './mcp/server.js';

startMcpServer().catch((err: unknown) => {
  process.stderr.write(
    `qa-runner MCP server failed: ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
