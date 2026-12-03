// Manual check, not part of npm test (it needs the network): a real MCP client process launches
// the server over stdio, the way Kiro does from .kiro/settings/mcp.json, and calls it against the
// live registry. Usage (repo root): node packages/mcp-registry/test/stdio-live.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const transport = new StdioClientTransport({ command: "node", args: ["--import", "tsx", "packages/mcp-registry/src/main.ts"], stderr: "inherit" });
const client = new Client({ name: "stdio-live-check", version: "1.0.0" });
await client.connect(transport);
const text = async (name, args) => (await client.callTool({ name, arguments: args })).content[0].text;
console.log("tools:", (await client.listTools()).tools.map((t) => t.name).join(", "));
const status = JSON.parse(await text("registry_status", {}));
console.log("registry_status:", JSON.stringify({ source: status.source, verified: status.verified, operatorPinned: status.operatorPinned, registrySeq: status.registryHead.seq, revocationSeq: status.revocationHead.seq, revokedRecords: status.revokedRecords, issuers: status.issuers.map((i) => `${i.issuerId} (${i.keys.length} keys)`) }));
const demos = await (await fetch("https://dokiman.amah.ai/api/demo/records")).json();
for (const d of demos) {
  const r = JSON.parse(await text("verify_record", { link: d.url, ...(d.body ? { body: JSON.stringify(d.body) } : {}) }));
  console.log(`verify_record ${d.slug}: ${r.verdict} ${r.trust} reasons=${JSON.stringify(r.reasons)} bodyChecked=${r.bodyChecked}`);
}
await client.close();
