import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  canonicalize,
  CTX,
  domainMessage,
  fromBase64url,
  fromHex,
  headAfter,
  headSigValid,
  keyFromSecret,
  keyIdOf,
  type LogEntry,
  parseCanonical,
  registryView,
  replayRegistry,
  replayRevocations,
  revocationView,
  sha256,
  toBase64url,
  toHex,
  utf8,
  verify,
  verifySig,
} from "../src/index.js";
import { buildVectors } from "../scripts/vectors.js";

const file = JSON.parse(readFileSync(new URL("../test-vectors/dokiman-v1.json", import.meta.url), "utf8"));

describe("shared test vectors (DSK-3)", () => {
  it("the committed file matches what the code produces now (run `npm run vectors` after a deliberate change)", () => {
    expect(file).toEqual(JSON.parse(JSON.stringify(buildVectors())));
  });

  it("keys: seed text -> seed -> public key -> key ID", () => {
    for (const k of file.keys) {
      expect(toHex(sha256(utf8(k.seedText)))).toBe(k.seedHex);
      const key = keyFromSecret(fromHex(k.seedHex), { role: k.role, label: k.label, demo: true });
      expect(toBase64url(key.publicKey)).toBe(k.publicKey);
      expect(toBase64url(keyIdOf(key.publicKey))).toBe(k.keyId);
    }
  });

  it("canonical: valid inputs give the expected text; invalid values and non-canonical texts are refused", () => {
    for (const v of file.canonical.valid) expect(canonicalize(JSON.parse(v.input))).toBe(v.canonical);
    for (const v of file.canonical.invalid) expect(() => canonicalize(JSON.parse(v.input))).toThrow();
    for (const v of file.canonical.parseInvalid) expect(() => parseCanonical(v.input)).toThrow();
    for (const v of file.canonical.valid) expect(parseCanonical(v.canonical)).toEqual(JSON.parse(v.input));
  });

  it("records: canonical card, signed message, signature, envelope and verdict", () => {
    const reg = replayRegistry(file.logs.registry.map((x: { entry: LogEntry }) => x.entry), fromBase64url(file.keys[0].publicKey));
    if (!reg.ok) throw new Error("registry");
    const rev = replayRevocations(file.logs.revocations.map((x: { entry: LogEntry }) => x.entry), fromBase64url(file.keys[0].publicKey), reg.state);
    if (!rev.ok) throw new Error("revocations");
    const ctx = { registry: registryView(reg.state), revocations: revocationView(rev.state), offline: false, snapshotAt: "" };
    for (const r of file.records) {
      expect(canonicalize(r.card)).toBe(r.cardText);
      expect(toHex(domainMessage(CTX.record, utf8(r.cardText)))).toBe(r.signedMessageHex);
      if (r.bodyText) expect(toBase64url(sha256(utf8(r.bodyText)))).toBe(r.bodyDigest);
      expect(verify(r.url, ctx, r.bodyText).verdict).toBe(r.expectedVerdict);
      const env = fromBase64url(r.envelope);
      const signer = file.keys.find((k: { name: string }) => k.name === r.signer);
      const ok = verifySig(CTX.record, utf8(r.cardText), env.slice(10, 74), fromBase64url(signer.publicKey));
      expect(ok).toBe(r.expectedVerdict !== "ALTERED");
    }
  });

  it("logs: canonical entries, hashes, chain and signed heads", () => {
    const op = fromBase64url(file.keys[0].publicKey);
    for (const stream of ["registry", "revocations"] as const) {
      const list = file.logs[stream] as { entry: LogEntry; canonical: string; hash: string }[];
      for (const x of list) {
        expect(canonicalize(x.entry)).toBe(x.canonical);
        expect(headAfter(x.entry).hash).toBe(x.hash);
      }
      const head = file.logs[stream === "registry" ? "registryHead" : "revocationHead"];
      const { sig, ...h } = head;
      expect(h.hash).toBe(list[list.length - 1]!.hash);
      expect(headSigValid(h, sig, op)).toBe(true);
    }
  });
});
