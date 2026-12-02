import { z } from "zod";
import { fromBase64url, toBase64url, utf8 } from "./bytes.js";
import { canonicalize, type CanonicalValue } from "./canonical.js";
import { CTX, sha256Hex, sign, type SigningKey, verifySig } from "./crypto.js";
import { b64 } from "./record.js";

/**
 * Append-only, hash-chained log. Two streams use it: the issuer registry and the
 * revocation list. Tamper-evident, not tamper-proof: whoever keeps an earlier head
 * detects a rewritten history; comparing heads is what detects a split view.
 */
export const STREAMS = ["registry", "revocations"] as const;
export type Stream = (typeof STREAMS)[number];
export const GENESIS_HASH = "0".repeat(64);

export const isoTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/, "UTC time YYYY-MM-DDTHH:MM:SSZ");

export const logEntrySchema = z.strictObject({
  v: z.literal(1),
  stream: z.enum(STREAMS),
  seq: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  prev: z.string().regex(/^[0-9a-f]{64}$/),
  at: isoTime,
  op: z.string().regex(/^[A-Z_]{3,32}$/),
  data: z.record(z.string(), z.unknown()),
  issuerSig: b64(64).optional(),
  operatorSig: b64(64),
});
export type LogEntry = z.infer<typeof logEntrySchema>;

/** Head of a log: last sequence number, its hash and time. Empty log: seq -1. */
export interface Head {
  stream: Stream;
  seq: number;
  hash: string;
  at: string;
}

export function emptyHead(stream: Stream): Head {
  return { stream, seq: -1, hash: GENESIS_HASH, at: "" };
}

export function entryHash(entry: LogEntry): string {
  return sha256Hex(utf8(canonicalize(entry)));
}

function operatorMessage(entry: Omit<LogEntry, "operatorSig"> & { operatorSig?: string }): Uint8Array {
  const { operatorSig: _omit, ...unsigned } = entry;
  return utf8(canonicalize(unsigned));
}

/** What an issuer signs when it submits an entry (before seq, prev and time exist). */
export function issuerMessage(stream: Stream, op: string, data: CanonicalValue): Uint8Array {
  return utf8(canonicalize({ stream, op, data }));
}

export function issuerSign(stream: Stream, op: string, data: CanonicalValue, key: SigningKey): string {
  return toBase64url(sign(CTX.logIssuer, issuerMessage(stream, op, data), key));
}

export function issuerSigValid(entry: LogEntry, publicKey: Uint8Array): boolean {
  if (entry.issuerSig === undefined) return false;
  return verifySig(
    CTX.logIssuer,
    issuerMessage(entry.stream, entry.op, entry.data as CanonicalValue),
    fromBase64url(entry.issuerSig),
    publicKey,
  );
}

/** Build the next entry after `head`, signed by the operator. Pure. */
export function makeEntry(
  head: Head,
  next: { op: string; data: CanonicalValue & Record<string, unknown>; at: string; issuerSig?: string },
  operator: SigningKey,
): LogEntry {
  if (operator.role !== "operator") throw new Error("operator key required");
  const unsigned = {
    v: 1 as const,
    stream: head.stream,
    seq: head.seq + 1,
    prev: head.hash,
    at: next.at,
    op: next.op,
    data: next.data,
    ...(next.issuerSig !== undefined ? { issuerSig: next.issuerSig } : {}),
  };
  const operatorSig = toBase64url(sign(CTX.log, operatorMessage(unsigned), operator));
  return { ...unsigned, operatorSig };
}

export function headAfter(entry: LogEntry): Head {
  return { stream: entry.stream, seq: entry.seq, hash: entryHash(entry), at: entry.at };
}

/** Signed head, for publishing and comparing between viewers. */
export function signHead(head: Head, operator: SigningKey): string {
  return toBase64url(sign(CTX.head, utf8(canonicalize({ ...head })), operator));
}

export function headSigValid(head: Head, sig: string, operatorPublicKey: Uint8Array): boolean {
  try {
    return verifySig(CTX.head, utf8(canonicalize({ ...head })), fromBase64url(sig), operatorPublicKey);
  } catch {
    return false;
  }
}

export type LogFailure =
  | "SCHEMA"
  | "STREAM"
  | "FORK"
  | "SEQ_GAP"
  | "PREV_HASH"
  | "TIME_ORDER"
  | "OPERATOR_SIG"
  | "RULE";

export type ReplayResult<S> =
  | { ok: true; head: Head; state: S }
  | { ok: false; seq: number; failure: LogFailure; detail: string };

export class LogRuleError extends Error {}

/**
 * Verify entries that must extend `from` (the cached head and state) and apply each
 * one with `apply`, which throws LogRuleError when an operation breaks a rule. The
 * cached state is never modified; on failure nothing is returned but the reason.
 */
export function replay<S>(
  entries: readonly unknown[],
  opts: {
    stream: Stream;
    operatorPublicKey: Uint8Array;
    from: { head: Head; state: S };
    apply: (state: S, entry: LogEntry) => void;
  },
): ReplayResult<S> {
  let head = opts.from.head;
  const state = structuredClone(opts.from.state);
  for (let i = 0; i < entries.length; i++) {
    const parsed = logEntrySchema.safeParse(entries[i]);
    const expectedSeq = head.seq + 1;
    if (!parsed.success) return { ok: false, seq: expectedSeq, failure: "SCHEMA", detail: parsed.error.issues[0]?.message ?? "" };
    const e = parsed.data;
    let canonicalOk = true;
    try {
      canonicalize(e);
    } catch {
      canonicalOk = false;
    }
    if (!canonicalOk) return { ok: false, seq: expectedSeq, failure: "SCHEMA", detail: "entry not canonical" };
    if (e.stream !== opts.stream) return { ok: false, seq: e.seq, failure: "STREAM", detail: e.stream };
    if (e.seq !== expectedSeq) {
      return { ok: false, seq: expectedSeq, failure: "SEQ_GAP", detail: `got ${e.seq}` };
    }
    if (e.prev !== head.hash) {
      return { ok: false, seq: e.seq, failure: i === 0 && head.seq >= 0 ? "FORK" : "PREV_HASH", detail: "prev does not match" };
    }
    if (e.at < head.at) return { ok: false, seq: e.seq, failure: "TIME_ORDER", detail: e.at };
    if (!verifySig(CTX.log, operatorMessage(e), fromBase64url(e.operatorSig), opts.operatorPublicKey)) {
      return { ok: false, seq: e.seq, failure: "OPERATOR_SIG", detail: "operator signature" };
    }
    try {
      opts.apply(state, e);
    } catch (err) {
      if (err instanceof LogRuleError) return { ok: false, seq: e.seq, failure: "RULE", detail: err.message };
      throw err;
    }
    head = headAfter(e);
  }
  return { ok: true, head, state };
}
