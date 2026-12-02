import { describe, expect, it } from "vitest";
import {
  createVault,
  fromBase64url,
  headSigValid,
  issuerSign,
  keyFromSecret,
  type LogEntry,
  registryView,
  replayRegistry,
  replayRevocations,
  revocationView,
  sha256,
  toBase64url,
  utf8,
  verify,
  type VerifyContext,
} from "@dokiman/core";
import { createApp } from "../server/app";
import { seedDemo } from "../server/seed";
import { memoryStore } from "../server/store";
import { currentIssuerKey, demoRecords, issuerKey, kid, PROTECTED_DEMO_SLUGS } from "../src/lib/demo";

const operator = keyFromSecret(sha256(utf8("dokiman test operator")), { role: "operator", label: "DEMO test operator", demo: true });
const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));

function setup(now = new Date("2026-12-02T15:00:00Z")) {
  const store = memoryStore();
  seedDemo(store, operator, now);
  const demos = demoRecords();
  const app = createApp({
    store,
    operator,
    now: () => now,
    protectedRecordIds: new Set(demos.filter((d) => PROTECTED_DEMO_SLUGS.includes(d.slug)).map((d) => d.signed.card.id)),
    demoRecords: demos.map((d) => ({ slug: d.slug, url: d.url, body: d.signed.body ?? null })),
    rateLimit: { max: 1000, windowMs: 60_000 },
  });
  return { store, app, demos };
}

const json = (body: unknown, extra: Record<string, string> = {}) => ({
  method: "POST",
  headers: { "content-type": "application/json", ...extra },
  body: JSON.stringify(body),
});

async function ctxFrom(app: ReturnType<typeof setup>["app"]): Promise<VerifyContext> {
  const reg = (await (await app.request("/api/log/registry/entries")).json()) as { entries: LogEntry[] };
  const rev = (await (await app.request("/api/log/revocations/entries")).json()) as { entries: LogEntry[] };
  const r = replayRegistry(reg.entries, operator.publicKey);
  if (!r.ok) throw new Error("registry");
  const v = replayRevocations(rev.entries, operator.publicKey, r.state);
  if (!v.ok) throw new Error("revocations");
  return { registry: registryView(r.state), revocations: revocationView(v.state), offline: false, snapshotAt: "2026-12-02T15:00:00Z" };
}

describe("seeded DEMO story", () => {
  it("serves signed heads that verify with the operator key", async () => {
    const { app } = setup();
    const j = (await (await app.request("/api/log/registry/head")).json()) as { head: never; sig: string };
    expect(headSigValid(j.head, j.sig, operator.publicKey)).toBe(true);
  });

  it("Nadège's records give the expected verdicts", async () => {
    const { app, demos } = setup();
    const ctx = await ctxFrom(app);
    const by = Object.fromEntries(demos.map((d) => [d.slug, verify(d.url, ctx, d.signed.body)]));
    expect(by.diploma!.verdict).toBe("VALID"); // signed with the 2015 key, retired by the 2026 rotation
    expect(by.transcript!.verdict).toBe("VALID");
    expect(by.transcript!.trust).toBe("RECONSTRUCTED");
    expect(by.transcript!.bodyChecked).toBe(true);
    expect(by.birth!.verdict).toBe("VALID");
    expect(by.birth!.trust).toBe("DECLARED");
    expect(by.birth!.witnessesChecked).toBe(true);
    expect(by.revoked!.verdict).toBe("REVOKED");
  });

  it("seeding twice does nothing", () => {
    const { store } = setup();
    expect(seedDemo(store, operator).seeded).toBe(false);
  });
});

describe("revocations API", () => {
  const signedRevoke = (recordId: string, key = currentIssuerKey("lycee-demo-soleil"), issuerId = "lycee-demo-soleil") => {
    const data = { issuerId, recordId, keyId: kid(key), reason: "ERROR" as const };
    return { data, issuerSig: issuerSign("revocations", "RECORD_REVOKE", data, key) };
  };

  it("appends an issuer-signed revocation, countersigned by the operator", async () => {
    const { app } = setup();
    const recordId = toBase64url(rnd(16));
    const r = await app.request("/api/log/revocations/entries", json(signedRevoke(recordId)));
    expect(r.status).toBe(201);
    const ctx = await ctxFrom(app);
    expect(ctx.revocations.record("lycee-demo-soleil", recordId)).toBeDefined();
    // the same revocation again is a conflict
    expect((await app.request("/api/log/revocations/entries", json(signedRevoke(recordId)))).status).toBe(409);
  });

  it("refuses the demo showcase records", async () => {
    const { app, demos } = setup();
    const diploma = demos.find((d) => d.slug === "diploma")!;
    expect((await app.request("/api/log/revocations/entries", json(signedRevoke(diploma.signed.card.id)))).status).toBe(403);
  });

  it("refuses a bad issuer signature and a retired key", async () => {
    const { app } = setup();
    const body = signedRevoke(toBase64url(rnd(16)));
    body.issuerSig = toBase64url(rnd(64));
    expect((await app.request("/api/log/revocations/entries", json(body))).status).toBe(400);
    const retired = issuerKey("lycee-demo-soleil 2015");
    expect((await app.request("/api/log/revocations/entries", json(signedRevoke(toBase64url(rnd(16)), retired)))).status).toBe(403);
    // a key of another issuer
    const other = currentIssuerKey("universite-demo-lumiere");
    const forged = signedRevoke(toBase64url(rnd(16)), other);
    expect((await app.request("/api/log/revocations/entries", json(forged))).status).toBe(403);
  });

  it("rejects cross-origin writes and non-JSON bodies", async () => {
    const { app } = setup();
    const r = await app.request("http://dokiman.test/api/log/revocations/entries", json(signedRevoke(toBase64url(rnd(16))), { origin: "https://evil.example", host: "dokiman.test" }));
    expect(r.status).toBe(403);
    const r2 = await app.request("/api/share", { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" });
    expect(r2.status).toBe(400);
  });
});

describe("vault API stores ciphertext only", () => {
  it("creates, refuses unauthenticated writes, and detects stale versions", async () => {
    const { app } = setup();
    const v = await createVault("correct horse battery", rnd, { iterations: 1000, minIterations: 1000 });
    const id = v.header.vaultId;
    expect((await app.request("/api/vault", json({ header: v.header, authKeyHash: v.authKeyHash }))).status).toBe(201);
    expect((await app.request("/api/vault", json({ header: v.header, authKeyHash: v.authKeyHash }))).status).toBe(409);
    expect((await app.request(`/api/vault/${id}/header`)).status).toBe(200);
    const put = (auth: string, baseVersion: number) =>
      app.request(`/api/vault/${id}`, {
        method: "PUT",
        headers: { "content-type": "application/json", authorization: `Dokiman ${auth}` },
        body: JSON.stringify({ baseVersion, items: [{ itemId: "rec-1", iv: toBase64url(rnd(12)), ct: toBase64url(rnd(40)) }] }),
      });
    expect((await put(toBase64url(rnd(32)), 0)).status).toBe(401);
    expect((await put(toBase64url(v.authKey), 0)).status).toBe(200);
    expect((await put(toBase64url(v.authKey), 0)).status).toBe(409);
    const got = await app.request(`/api/vault/${id}`, { headers: { authorization: `Dokiman ${toBase64url(v.authKey)}` } });
    expect(((await got.json()) as { version: number }).version).toBe(1);
    expect((await app.request(`/api/vault/${id}`)).status).toBe(401);
  });
});

describe("share API", () => {
  it("creates, reads, expires and deletes with the token only", async () => {
    let now = new Date("2026-12-02T15:00:00Z");
    const store = memoryStore();
    seedDemo(store, operator, now);
    const app = createApp({ store, operator, now: () => now, rateLimit: { max: 1000, windowMs: 60_000 } });
    const r = await app.request("/api/share", json({ iv: toBase64url(rnd(12)), ct: toBase64url(rnd(64)), days: 7 }));
    expect(r.status).toBe(201);
    const { id, deleteToken } = (await r.json()) as { id: string; deleteToken: string };
    expect((await app.request(`/api/share/${id}`)).status).toBe(200);
    expect((await app.request(`/api/share/${id}`, { method: "DELETE", headers: { "x-delete-token": toBase64url(rnd(32)) } })).status).toBe(403);
    now = new Date("2026-12-10T15:00:01Z");
    expect((await app.request(`/api/share/${id}`)).status).toBe(404);
    now = new Date("2026-12-02T16:00:00Z");
    const r2 = await app.request("/api/share", json({ iv: toBase64url(rnd(12)), ct: toBase64url(rnd(64)), days: 1 }));
    const s2 = (await r2.json()) as { id: string; deleteToken: string };
    expect((await app.request(`/api/share/${s2.id}`, { method: "DELETE", headers: { "x-delete-token": s2.deleteToken } })).status).toBe(204);
    expect((await app.request(`/api/share/${s2.id}`)).status).toBe(404);
    void deleteToken;
  });
});

describe("security headers", () => {
  it("sends a strict CSP and no-store on the API", async () => {
    const { app } = setup();
    const r = await app.request("/api/health");
    expect(r.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect(r.headers.get("content-security-policy")).not.toContain("unsafe");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(fromBase64url(((await (await app.request("/api/operator")).json()) as { publicKey: string }).publicKey)).toEqual(operator.publicKey);
  });
});
