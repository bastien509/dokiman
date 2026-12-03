#!/usr/bin/env node
// stdio entry point for dokiman-registry. From the repo root:
//   node --import tsx packages/mcp-registry/src/main.ts
// Registered for Kiro in .kiro/settings/mcp.json. Logs go to stderr only (stdout is the MCP channel).
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";
import { loadTrust, pinnedOperatorKey, registryBase } from "./trust.js";

console.error(`[dokiman-registry] registry ${registryBase()}; operator key ${pinnedOperatorKey() ? "pinned from config" : "NOT pinned (taken from the site)"}`);
await createServer({ loadTrust: (base) => loadTrust({ base }) }).connect(new StdioServerTransport());
