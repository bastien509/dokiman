// T3.2: seed the DEMO registry and revocation log when they are empty, and load or create
// the operator key. The operator secret lives only in the ignored .secrets/ folder.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  emptyHead,
  fromHex,
  type Head,
  headAfter,
  issuerSign,
  keyFromSecret,
  type LogEntry,
  makeEntry,
  type SigningKey,
  toBase64url,
  toHex,
} from "@dokiman/core";
import { DEMO_ISSUERS, demoRecords, issuerKey, kid } from "../src/lib/demo";
import type { Store } from "./store";

export function loadOrCreateOperator(secretsDir: string): SigningKey {
  const p = join(secretsDir, "operator.key");
  if (!existsSync(p)) {
    mkdirSync(secretsDir, { recursive: true });
    const secret = crypto.getRandomValues(new Uint8Array(32));
    writeFileSync(p, `${toHex(secret)}\n`, { mode: 0o600 });
  }
  const key = keyFromSecret(fromHex(readFileSync(p, "utf8").trim()), { role: "operator", label: "DEMO Dokiman operator", demo: true });
  writeFileSync(join(secretsDir, "operator.pub"), `${toBase64url(key.publicKey)}\n`);
  return key;
}

const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

/** Appends the DEMO issuers, keys, one rotation and one revoked record. No-op if seeded. */
export function seedDemo(store: Store, operator: SigningKey, now: Date = new Date()): { seeded: boolean } {
  if (store.readLog("registry").length > 0) return { seeded: false };
  const at = iso(now);
  let head: Head = emptyHead("registry");
  const add = (op: string, data: Record<string, unknown>, issuerSig?: string): LogEntry => {
    const e = makeEntry(head, { op, data: data as never, at, ...(issuerSig ? { issuerSig } : {}) }, operator);
    store.append("registry", e);
    head = headAfter(e);
    return e;
  };

  for (const iss of DEMO_ISSUERS) {
    add("ISSUER_ADD", { issuerId: iss.issuerId, name: iss.name, kind: iss.kind, country: iss.country, demo: true });
    const first = iss.keys[0]!;
    const k0 = issuerKey(first.seed);
    add("KEY_ADD", { issuerId: iss.issuerId, keyId: kid(k0), publicKey: toBase64url(k0.publicKey), validFrom: first.validFrom, label: k0.label });
    for (const next of iss.keys.slice(1)) {
      const old = issuerKey(iss.keys[next.rotatesFrom ?? 0]!.seed);
      const nk = issuerKey(next.seed);
      const data = {
        issuerId: iss.issuerId,
        oldKeyId: kid(old),
        newKeyId: kid(nk),
        publicKey: toBase64url(nk.publicKey),
        validFrom: next.validFrom,
        label: nk.label,
      };
      add("KEY_ROTATE", data, issuerSign("registry", "KEY_ROTATE", data, old));
    }
  }

  // The misspelled diploma was replaced by the correct one: revoked as SUPERSEDED,
  // signed by the school's current key.
  const revoked = demoRecords().find((r) => r.slug === "revoked")!;
  const signer = issuerKey("lycee-demo-soleil 2026");
  const data = { issuerId: "lycee-demo-soleil", recordId: revoked.signed.card.id, keyId: kid(signer), reason: "SUPERSEDED" };
  const e = makeEntry(
    emptyHead("revocations"),
    { op: "RECORD_REVOKE", data, at, issuerSig: issuerSign("revocations", "RECORD_REVOKE", data, signer) },
    operator,
  );
  store.append("revocations", e);
  return { seeded: true };
}

export function defaultDirs(repo: string) {
  return { secrets: process.env.DOKIMAN_SECRETS ?? join(repo, ".secrets"), data: process.env.DOKIMAN_DATA ?? join(repo, "var") };
}
