// A real MCP client talks to dokiman-registry over the SDK's in-memory transport. The "registry
// site" is a fake fetch that serves the shared test vectors' logs, so the expected verdicts are
// the vectors' own (packages/core/test-vectors/dokiman-v1.json).
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { beforeAll, describe, expect, it } from "vitest";
import { createServer } from "../src/server.js";
import { type Fetch, loadTrust, registryBase } from "../src/trust.js";

const v = JSON.parse(readFileSync(new URL("../../core/test-vectors/dokiman-v1.json", import.meta.url), "utf8"));
const operator = v.keys.find((k: { name: string }) => k.name === "operator").publicKey as string;
const entries = (stream: string) => v.logs[stream].map((x: { entry: unknown }) => x.entry);
const head = (name: string) => {
  const { sig, ...h } = v.logs[name];
  return { head: h, sig };
};
function fakeSite(tamper?: (stream: string, list: Record<string, unknown>[]) => void): Fetch {
  return async (url) => {
    const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
    if (url.endsWith("/api/operator")) return ok({ publicKey: operator });
    for (const [stream, h] of [["registry", "registryHead"], ["revocations", "revocationHead"]] as const) {
      if (url.includes(`/api/log/${stream}/entries`)) {
        const list = structuredClone(entries(stream));
        tamper?.(stream, list);
        return ok({ entries: list, ...head(h) });
      }
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
}

async function connect(fetchFn: Fetch, operatorKey?: string) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer({ loadTrust: (base) => loadTrust({ base: base ?? "https://registry.example", fetch: fetchFn, ...(operatorKey ? { operatorKey } : {}) }) }).connect(b);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(a);
  return async (name: string, args: Record<string, unknown>) => {
    const r = await client.callTool({ name, arguments: args });
    const text = (r.content as Array<{ text: string }>)[0]!.text;
    return { isError: r.isError === true, text, data: r.isError ? undefined : JSON.parse(text) };
  };
}

let call: Awaited<ReturnType<typeof connect>>;
beforeAll(async () => {
  call = await connect(fakeSite(), operator);
});

describe("dokiman-registry MCP server", () => {
  it("lists exactly the three read-only tools", async () => {
    const [a, b] = InMemoryTransport.createLinkedPair();
    await createServer({ loadTrust: async () => { throw new Error("unused"); } }).connect(b);
    const client = new Client({ name: "t", version: "1" });
    await client.connect(a);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["decode_record", "registry_status", "verify_record"]);
  });

  it("verify_record gives every vector record its expected verdict", async () => {
    for (const r of v.records) {
      const out = await call("verify_record", { link: r.url, ...(r.bodyText ? { body: r.bodyText } : {}) });
      expect(out.data.verdict, r.name).toBe(r.expectedVerdict);
      expect(out.data.registry.operatorPinned).toBe(true);
    }
  });

  it("verify_record accepts the body in any JSON spelling, and still catches a changed body", async () => {
    const r = v.records.find((x: { name: string }) => x.name === "RECONSTRUCTED transcript with body");
    const pretty = JSON.stringify(JSON.parse(r.bodyText), null, 2);
    expect((await call("verify_record", { link: r.url, body: pretty })).data.verdict).toBe("VALID");
    const changed = JSON.parse(r.bodyText);
    changed.lines[0].grade = "20/20";
    const out = await call("verify_record", { link: r.url, body: JSON.stringify(changed, null, 2) });
    expect(out.data.verdict).toBe("ALTERED");
    expect(out.data.reasons).toEqual(["BODY_DIGEST"]);
  });

  it("verify_record shows the DECLARED notice and no issuer for a declared record", async () => {
    const r = v.records.find((x: { card: { trust: string } }) => x.card.trust === "DECLARED");
    const out = await call("verify_record", { link: r.url, body: r.bodyText });
    expect(out.data.presentation.institutionConfirmed).toBe(false);
    expect(out.data.presentation.issuerName).toBeUndefined();
    expect(out.data.presentation.trustNoticeKey).toBe("trust.DECLARED.notice");
    expect(out.data.witnessesChecked).toBe(true);
  });

  it("refuses to give a verdict when the registry log has been tampered with", async () => {
    const bad = await connect(fakeSite((stream, list) => {
      if (stream === "registry") (list[0]!.data as Record<string, unknown>).name = "Lycée DEMO Forged";
    }), operator);
    const out = await bad("verify_record", { link: v.records[0].url });
    expect(out.isError).toBe(true);
    expect(out.text).toMatch(/registry not trusted, no verdict given: registry log does not verify at seq 0: OPERATOR_SIG/);
  });

  it("refuses when the site's logs are signed by another operator than the pinned key", async () => {
    const other = v.keys.find((k: { name: string }) => k.name === "lyceeA").publicKey;
    const out = await (await connect(fakeSite(), other))("registry_status", {});
    expect(out.isError).toBe(true);
    expect(out.text).toMatch(/OPERATOR_SIG/);
  });

  it("decode_record reads a link offline and reports its length against the QR limit", async () => {
    const r = v.records[0];
    const out = await call("decode_record", { link: r.url });
    expect(out.data.verified).toBe(false);
    expect(out.data.card.id).toBe(r.card.id);
    expect(out.data.linkLength).toBe(r.url.length);
    expect(out.data.fitsQrLimit).toBe(true);
    expect((await call("decode_record", { link: "not a link" })).isError).toBe(true);
  });

  it("registry_status lists issuers, keys with rotation, and revocations", async () => {
    const out = await call("registry_status", {});
    expect(out.data.verified).toBe(true);
    expect(out.data.revokedRecords).toBe(1);
    const lycee = out.data.issuers.find((i: { issuerId: string }) => i.issuerId === "lycee-demo-soleil");
    expect(lycee.keys).toHaveLength(2);
    expect(lycee.keys[0].retiredOn).toBe("2026-06-01");
  });

  it("only accepts https registries (or http to localhost), with no path", () => {
    expect(registryBase("https://dokiman.amah.ai/")).toBe("https://dokiman.amah.ai");
    expect(registryBase("http://127.0.0.1:4095")).toBe("http://127.0.0.1:4095");
    for (const bad of ["http://dokiman.amah.ai", "https://dokiman.amah.ai/api", "file:///etc/passwd"]) expect(() => registryBase(bad)).toThrow();
  });
});
