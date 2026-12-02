import { z } from "zod";
import { fromBase64url, toBase64url } from "./bytes.js";
import { keyIdOf } from "./crypto.js";
import {
  emptyHead,
  type Head,
  issuerSigValid,
  type LogEntry,
  LogRuleError,
  replay,
  type ReplayResult,
} from "./log.js";
import { b64, isoDate, issuerId, text } from "./record.js";

export const ISSUER_KINDS = ["SCHOOL", "CIVIL_REGISTRY"] as const;

export interface IssuerInfo {
  issuerId: string;
  name: string;
  kind: (typeof ISSUER_KINDS)[number];
  country: string;
  demo: boolean;
  addedAt: string;
}

export interface KeyInfo {
  issuerId: string;
  keyId: string;
  publicKey: Uint8Array;
  label: string;
  validFrom: string;
  /** Planned retirement (rotation): records issued on or after this date are not covered. */
  retiredOn?: string;
  /** Compromise: every record signed with this key is revoked. */
  compromised?: { effective: string; seq: number };
}

export interface RevocationInfo {
  issuerId: string;
  recordId: string;
  reason: "SUPERSEDED" | "ERROR" | "FRAUD";
  at: string;
  seq: number;
}

/** Read-only view used by verify(). */
export interface RegistryView {
  issuer(issuerId: string): IssuerInfo | undefined;
  key(issuerId: string, keyId: string): KeyInfo | undefined;
}
export interface RevocationView {
  record(issuerId: string, recordId: string): RevocationInfo | undefined;
}

export interface RegistryState {
  issuers: Map<string, IssuerInfo>;
  keys: Map<string, KeyInfo>;
}
export interface RevocationState {
  records: Map<string, RevocationInfo>;
}

const keyRef = (issuer: string, keyId: string) => `${issuer}/${keyId}`;

export function emptyRegistry(): RegistryState {
  return { issuers: new Map(), keys: new Map() };
}
export function emptyRevocations(): RevocationState {
  return { records: new Map() };
}

export const opSchemas = {
  ISSUER_ADD: z.strictObject({
    issuerId,
    name: text(120),
    kind: z.enum(ISSUER_KINDS),
    country: z.string().regex(/^[A-Z]{2}$/),
    demo: z.boolean(),
  }),
  KEY_ADD: z.strictObject({ issuerId, keyId: b64(8), publicKey: b64(32), validFrom: isoDate, label: text(80) }),
  KEY_ROTATE: z.strictObject({
    issuerId,
    oldKeyId: b64(8),
    newKeyId: b64(8),
    publicKey: b64(32),
    validFrom: isoDate,
    label: text(80),
  }),
  KEY_REVOKE: z.strictObject({
    issuerId,
    keyId: b64(8),
    reason: z.enum(["ROTATED", "COMPROMISED"]),
    effective: isoDate,
  }),
  RECORD_REVOKE: z.strictObject({
    issuerId,
    recordId: b64(16),
    keyId: b64(8),
    reason: z.enum(["SUPERSEDED", "ERROR", "FRAUD"]),
  }),
} as const;
export type OpName = keyof typeof opSchemas;
export type OpData<K extends OpName> = z.infer<(typeof opSchemas)[K]>;

function data<K extends OpName>(op: K, e: LogEntry): OpData<K> {
  const r = opSchemas[op].safeParse(e.data);
  if (!r.success) throw new LogRuleError(`${op}: ${r.error.issues[0]?.message ?? "bad data"}`);
  return r.data as OpData<K>;
}

function rule(ok: boolean, msg: string): void {
  if (!ok) throw new LogRuleError(msg);
}

function checkNewKey(state: RegistryState, issuer: IssuerInfo, keyId: string, publicKey: string, label: string): Uint8Array {
  const pub = fromBase64url(publicKey);
  rule(toBase64url(keyIdOf(pub)) === keyId, "keyId does not match publicKey");
  rule(!state.keys.has(keyRef(issuer.issuerId, keyId)), "key already registered");
  rule(!issuer.demo || label.includes("DEMO"), "DEMO issuer key label must contain DEMO");
  return pub;
}

/** Registry rules (REG-1, REG-3, REG-9). Mutates `state`; replay() works on a copy. */
export function applyRegistry(state: RegistryState, e: LogEntry): void {
  switch (e.op) {
    case "ISSUER_ADD": {
      const d = data("ISSUER_ADD", e);
      rule(e.issuerSig === undefined, "ISSUER_ADD takes no issuer signature");
      rule(!state.issuers.has(d.issuerId), "issuer already exists");
      rule(!d.demo || (d.name.includes("DEMO") && d.issuerId.includes("demo")), "DEMO issuer needs DEMO in name and id");
      state.issuers.set(d.issuerId, { ...d, addedAt: e.at });
      return;
    }
    case "KEY_ADD": {
      const d = data("KEY_ADD", e);
      rule(e.issuerSig === undefined, "KEY_ADD takes no issuer signature");
      const issuer = state.issuers.get(d.issuerId);
      rule(issuer !== undefined, "unknown issuer");
      const pub = checkNewKey(state, issuer!, d.keyId, d.publicKey, d.label);
      state.keys.set(keyRef(d.issuerId, d.keyId), {
        issuerId: d.issuerId,
        keyId: d.keyId,
        publicKey: pub,
        label: d.label,
        validFrom: d.validFrom,
      });
      return;
    }
    case "KEY_ROTATE": {
      const d = data("KEY_ROTATE", e);
      const issuer = state.issuers.get(d.issuerId);
      rule(issuer !== undefined, "unknown issuer");
      const old = state.keys.get(keyRef(d.issuerId, d.oldKeyId));
      rule(old !== undefined, "unknown old key");
      rule(old!.compromised === undefined && old!.retiredOn === undefined, "old key is not active");
      rule(issuerSigValid(e, old!.publicKey), "rotation not signed by the old key");
      rule(d.validFrom >= old!.validFrom, "new key starts before the old key");
      const pub = checkNewKey(state, issuer!, d.newKeyId, d.publicKey, d.label);
      old!.retiredOn = d.validFrom;
      state.keys.set(keyRef(d.issuerId, d.newKeyId), {
        issuerId: d.issuerId,
        keyId: d.newKeyId,
        publicKey: pub,
        label: d.label,
        validFrom: d.validFrom,
      });
      return;
    }
    case "KEY_REVOKE": {
      const d = data("KEY_REVOKE", e);
      rule(e.issuerSig === undefined, "KEY_REVOKE is signed by the operator only");
      const key = state.keys.get(keyRef(d.issuerId, d.keyId));
      rule(key !== undefined, "unknown key");
      rule(key!.compromised === undefined, "key already revoked as compromised");
      if (d.reason === "ROTATED") {
        rule(key!.retiredOn === undefined, "key already retired");
        key!.retiredOn = d.effective;
      } else {
        key!.compromised = { effective: d.effective, seq: e.seq };
      }
      return;
    }
    default:
      throw new LogRuleError(`unknown registry op ${e.op}`);
  }
}

/**
 * Revocation rules (RVK-1, RVK-2). The issuer signature must come from a key registered
 * for that issuer. Whether the key was active at submission is checked by the API on
 * append; replay checks registration and signature, because keys are never removed.
 */
export function applyRevocation(registry: RegistryState) {
  return (state: RevocationState, e: LogEntry): void => {
    rule(e.op === "RECORD_REVOKE", `unknown revocation op ${e.op}`);
    const d = data("RECORD_REVOKE", e);
    const key = registry.keys.get(keyRef(d.issuerId, d.keyId));
    rule(key !== undefined, "revocation key not in registry");
    rule(issuerSigValid(e, key!.publicKey), "revocation not signed by the issuer key");
    const ref = keyRef(d.issuerId, d.recordId);
    rule(!state.records.has(ref), "record already revoked");
    state.records.set(ref, { issuerId: d.issuerId, recordId: d.recordId, reason: d.reason, at: e.at, seq: e.seq });
  };
}

export function replayRegistry(
  entries: readonly unknown[],
  operatorPublicKey: Uint8Array,
  from: { head: Head; state: RegistryState } = { head: emptyHead("registry"), state: emptyRegistry() },
): ReplayResult<RegistryState> {
  return replay(entries, { stream: "registry", operatorPublicKey, from, apply: applyRegistry });
}

export function replayRevocations(
  entries: readonly unknown[],
  operatorPublicKey: Uint8Array,
  registry: RegistryState,
  from: { head: Head; state: RevocationState } = { head: emptyHead("revocations"), state: emptyRevocations() },
): ReplayResult<RevocationState> {
  return replay(entries, { stream: "revocations", operatorPublicKey, from, apply: applyRevocation(registry) });
}

/** Is the key usable for a record issued on `issued` (VER-4, VER-6)? */
export function keyActiveOn(key: KeyInfo, issued: string): boolean {
  return key.validFrom <= issued && (key.retiredOn === undefined || issued < key.retiredOn);
}

export function registryView(state: RegistryState): RegistryView {
  return {
    issuer: (id) => state.issuers.get(id),
    key: (id, keyId) => state.keys.get(keyRef(id, keyId)),
  };
}
export function revocationView(state: RevocationState): RevocationView {
  return { record: (id, recordId) => state.records.get(keyRef(id, recordId)) };
}
