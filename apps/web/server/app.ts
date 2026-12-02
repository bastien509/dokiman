// Dokiman API (design 7, T3.1). Deliberately thin: it stores and serves the two public logs
// and ciphertext, checks signatures on append, and countersigns log entries with the
// operator key. It never decrypts anything and accepts no private key.
import { timingSafeEqual } from "node:crypto";
import { getConnInfo } from "@hono/node-server/conninfo";
import { type Context, Hono } from "hono";
import {
  fromBase64url,
  type Head,
  keyActiveOn,
  makeEntry,
  opSchemas,
  type RegistryState,
  replayRegistry,
  replayRevocations,
  type RevocationState,
  sha256Hex,
  signHead,
  type SigningKey,
  type Stream,
  toBase64url,
  vaultHeaderSchema,
  vaultItemSchema,
} from "@dokiman/core";
import { z } from "zod";
import { createRateLimiter } from "./rate-limit";
import type { Store } from "./store";

export interface AppDeps {
  store: Store;
  operator: SigningKey;
  now?: () => Date;
  /** Record IDs the public API refuses to revoke (the demo showcase). */
  protectedRecordIds?: ReadonlySet<string>;
  /** Public demo records served at /api/demo/records. */
  demoRecords?: unknown;
  rateLimit?: { max: number; windowMs: number };
}

export const MAX_SMALL_BODY = 16 * 1024;
export const MAX_VAULT_BODY = 6 * 1024 * 1024;
export const MAX_VAULT_ITEMS = 200;
export const MAX_SHARE_CT = 6 * 1024 * 1024;
export const MAX_REVOCATIONS = 5000;
const LOOPBACK = /^(127\.|::1$|::ffff:127\.)/;
const ID = /^[A-Za-z0-9_-]{22}$/; // base64url of 16 bytes

const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
const sameHex = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

class HttpError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 429,
    readonly code: string,
  ) {
    super(code);
  }
}

async function readJson(c: Context, max: number): Promise<unknown> {
  const len = Number(c.req.header("content-length") ?? "0");
  if (len > max) throw new HttpError(413, "TOO_LARGE");
  const text = await c.req.text();
  if (Buffer.byteLength(text) > max) throw new HttpError(413, "TOO_LARGE");
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "BAD_JSON");
  }
}

function parse<T>(schema: z.ZodType<T>, v: unknown): T {
  const r = schema.safeParse(v);
  if (!r.success) throw new HttpError(400, "BAD_REQUEST");
  return r.data;
}

export function createApp(deps: AppDeps) {
  const { store, operator } = deps;
  const now = deps.now ?? (() => new Date());
  const app = new Hono();
  const limiter = createRateLimiter(deps.rateLimit ?? { max: 60, windowMs: 5 * 60_000 });

  // Replay both logs at start: the server refuses to run on a log that does not verify.
  const reg = replayRegistry(store.readLog("registry"), operator.publicKey);
  if (!reg.ok) throw new Error(`registry log does not verify at seq ${reg.seq}: ${reg.failure}`);
  let registry: { head: Head; state: RegistryState } = { head: reg.head, state: reg.state };
  const rev = replayRevocations(store.readLog("revocations"), operator.publicKey, registry.state);
  if (!rev.ok) throw new Error(`revocation log does not verify at seq ${rev.seq}: ${rev.failure}`);
  let revocations: { head: Head; state: RevocationState } = { head: rev.head, state: rev.state };

  const clientKey = (c: Context) => {
    let peer: string | undefined;
    try {
      peer = getConnInfo(c).remote.address;
    } catch {
      peer = undefined;
    }
    // nginx overwrites X-Forwarded-For with $remote_addr; trust it only from loopback.
    if (peer !== undefined && LOOPBACK.test(peer)) {
      const xff = (c.req.header("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      if (xff.length) return xff[xff.length - 1]!;
    }
    return peer ?? "local";
  };
  const limit = (c: Context) => {
    if (limiter.hit(clientKey(c))) throw new HttpError(429, "RATE_LIMITED");
  };

  app.onError((e, c) => {
    if (e instanceof HttpError) return c.json({ error: e.code }, e.status);
    console.error("[dokiman] unexpected error", e instanceof Error ? e.message : "unknown");
    return c.json({ error: "SERVER_ERROR" }, 500);
  });

  app.use("*", async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "no-referrer");
    c.header("X-Frame-Options", "DENY");
    c.header("Cross-Origin-Opener-Policy", "same-origin");
    c.header("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
    c.header(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    if (c.req.path.startsWith("/api/")) c.header("Cache-Control", "no-store");
  });

  // Same-origin only for writes (CORS is never enabled; this also blocks cross-site form posts).
  app.use("/api/*", async (c, next) => {
    if (c.req.method !== "GET" && c.req.method !== "HEAD") {
      const origin = c.req.header("origin");
      const host = c.req.header("host");
      if (origin && host && new URL(origin).host !== host) throw new HttpError(403, "CROSS_ORIGIN");
      if (!(c.req.header("content-type") ?? "").startsWith("application/json") && c.req.method !== "DELETE") {
        throw new HttpError(400, "JSON_ONLY");
      }
    }
    await next();
  });

  app.get("/api/health", (c) => c.json({ ok: true, registrySeq: registry.head.seq, revocationSeq: revocations.head.seq }));

  app.get("/api/operator", (c) => c.json({ publicKey: toBase64url(operator.publicKey), label: operator.label }));

  // ---- public logs (GET whole or partial; no record ID is ever sent by a verifier) ----
  const headFor = (s: Stream) => (s === "registry" ? registry.head : revocations.head);
  const streamParam = (c: Context): Stream => {
    const s = c.req.param("stream");
    if (s !== "registry" && s !== "revocations") throw new HttpError(404, "NOT_FOUND");
    return s;
  };
  app.get("/api/log/:stream/head", (c) => {
    const s = streamParam(c);
    const head = headFor(s);
    return c.json({ head, sig: signHead(head, operator) });
  });
  app.get("/api/log/:stream/entries", (c) => {
    const s = streamParam(c);
    const after = Number(c.req.query("after") ?? "-1");
    if (!Number.isInteger(after) || after < -1) throw new HttpError(400, "BAD_REQUEST");
    const head = headFor(s);
    const entries = store.readLog(s).filter((e) => e.seq > after);
    return c.json({ entries, head, sig: signHead(head, operator) });
  });

  // ---- revocations: issuer-signed RECORD_REVOKE, operator countersigns (RVK-2, RVK-3) ----
  const revokeBody = z.strictObject({ data: opSchemas.RECORD_REVOKE, issuerSig: z.string().max(100) });
  app.post("/api/log/revocations/entries", async (c) => {
    limit(c);
    const body = parse(revokeBody, await readJson(c, MAX_SMALL_BODY));
    if (revocations.head.seq + 1 >= MAX_REVOCATIONS) throw new HttpError(409, "LOG_FULL");
    if (deps.protectedRecordIds?.has(body.data.recordId)) throw new HttpError(403, "PROTECTED_DEMO_RECORD");
    const key = registry.state.keys.get(`${body.data.issuerId}/${body.data.keyId}`);
    const today = iso(now()).slice(0, 10);
    if (!key || key.compromised || !keyActiveOn(key, today)) throw new HttpError(403, "KEY_NOT_ACTIVE");
    const at = iso(now());
    const entry = makeEntry(
      revocations.head,
      { op: "RECORD_REVOKE", data: body.data, at: at < revocations.head.at ? revocations.head.at : at, issuerSig: body.issuerSig },
      operator,
    );
    const r = replayRevocations([entry], operator.publicKey, registry.state, revocations);
    if (!r.ok) throw new HttpError(r.detail.includes("already revoked") ? 409 : 400, "REVOCATION_REJECTED");
    store.append("revocations", entry);
    revocations = { head: r.head, state: r.state };
    return c.json({ entry, head: r.head }, 201);
  });

  // ---- vault: ciphertext only (VLT-4). Writes need the auth key; the server keeps its hash. ----
  const authOk = (c: Context, hash: string) => {
    const h = c.req.header("authorization") ?? "";
    const m = /^Dokiman ([A-Za-z0-9_-]{43})$/.exec(h);
    if (!m) return false;
    let raw: Uint8Array;
    try {
      raw = fromBase64url(m[1]!);
    } catch {
      return false;
    }
    return sameHex(sha256Hex(raw), hash);
  };
  const vaultCreate = z.strictObject({ header: vaultHeaderSchema, authKeyHash: z.string().regex(/^[0-9a-f]{64}$/) });
  app.post("/api/vault", async (c) => {
    limit(c);
    const body = parse(vaultCreate, await readJson(c, MAX_SMALL_BODY));
    const id = body.header.vaultId;
    if (store.getVault(id)) throw new HttpError(409, "VAULT_EXISTS");
    store.putVault(id, { header: body.header, authKeyHash: body.authKeyHash, items: [], version: 0, updatedAt: iso(now()) });
    return c.json({ id, version: 0 }, 201);
  });
  app.get("/api/vault/:id/header", (c) => {
    limit(c);
    const v = store.getVault(c.req.param("id"));
    if (!v) throw new HttpError(404, "NOT_FOUND");
    return c.json({ header: v.header });
  });
  app.get("/api/vault/:id", (c) => {
    limit(c);
    const v = store.getVault(c.req.param("id"));
    if (!v) throw new HttpError(404, "NOT_FOUND");
    if (!authOk(c, v.authKeyHash)) throw new HttpError(401, "AUTH");
    return c.json({ header: v.header, items: v.items, version: v.version, updatedAt: v.updatedAt });
  });
  const vaultPut = z.strictObject({ baseVersion: z.number().int().min(0), items: z.array(vaultItemSchema).max(MAX_VAULT_ITEMS) });
  app.put("/api/vault/:id", async (c) => {
    limit(c);
    const id = c.req.param("id");
    const v = store.getVault(id);
    if (!v) throw new HttpError(404, "NOT_FOUND");
    if (!authOk(c, v.authKeyHash)) throw new HttpError(401, "AUTH");
    const body = parse(vaultPut, await readJson(c, MAX_VAULT_BODY));
    if (body.baseVersion !== v.version) throw new HttpError(409, "STALE_VERSION");
    const ids = new Set(body.items.map((i) => i.itemId));
    if (ids.size !== body.items.length) throw new HttpError(400, "DUPLICATE_ITEM");
    const next = { ...v, items: body.items, version: v.version + 1, updatedAt: iso(now()) };
    store.putVault(id, next);
    return c.json({ version: next.version, updatedAt: next.updatedAt });
  });

  // ---- share links: ciphertext with an expiry; the key stays in the URL fragment (SHR-1, SHR-2) ----
  const shareCreate = z.strictObject({
    iv: z.string().regex(/^[A-Za-z0-9_-]{16}$/),
    ct: z.string().regex(/^[A-Za-z0-9_-]+$/).max(MAX_SHARE_CT),
    days: z.number().int().min(1).max(30),
  });
  app.post("/api/share", async (c) => {
    limit(c);
    const body = parse(shareCreate, await readJson(c, MAX_SHARE_CT + 1024));
    const id = toBase64url(crypto.getRandomValues(new Uint8Array(16)));
    const deleteToken = toBase64url(crypto.getRandomValues(new Uint8Array(32)));
    const expiresAt = iso(new Date(now().getTime() + body.days * 86_400_000));
    store.putShare(id, { iv: body.iv, ct: body.ct, expiresAt, deleteHash: sha256Hex(fromBase64url(deleteToken)) });
    return c.json({ id, deleteToken, expiresAt }, 201);
  });
  app.get("/api/share/:id", (c) => {
    limit(c);
    const id = c.req.param("id");
    if (!ID.test(id)) throw new HttpError(404, "NOT_FOUND");
    const s = store.getShare(id);
    if (!s || s.expiresAt <= iso(now())) {
      if (s) store.deleteShare(id);
      throw new HttpError(404, "NOT_FOUND");
    }
    return c.json({ iv: s.iv, ct: s.ct, expiresAt: s.expiresAt });
  });
  app.delete("/api/share/:id", (c) => {
    limit(c);
    const id = c.req.param("id");
    const s = ID.test(id) ? store.getShare(id) : undefined;
    if (!s) throw new HttpError(404, "NOT_FOUND");
    const token = c.req.header("x-delete-token") ?? "";
    let ok = false;
    try {
      ok = sameHex(sha256Hex(fromBase64url(token)), s.deleteHash);
    } catch {
      ok = false;
    }
    if (!ok) throw new HttpError(403, "AUTH");
    store.deleteShare(id);
    return c.body(null, 204);
  });

  app.get("/api/demo/records", (c) => c.json(deps.demoRecords ?? []));

  app.all("/api/*", () => {
    throw new HttpError(404, "NOT_FOUND");
  });

  return app;
}
