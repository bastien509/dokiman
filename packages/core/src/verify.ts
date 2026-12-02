import { fromBase64url, fromUtf8, toBase64url } from "./bytes.js";
import { parseCanonical } from "./canonical.js";
import { CTX, keyIdOf, verifySig } from "./crypto.js";
import { decodeEnvelope, envelopeFromInput, type Envelope } from "./envelope.js";
import { bodyDigest, witnessValid } from "./issue.js";
import { type Body, bodyProblems, bodySchema, type Card, cardSchema, type TrustLevel } from "./record.js";
import {
  type IssuerInfo,
  keyActiveOn,
  type KeyInfo,
  type RegistryView,
  type RevocationInfo,
  type RevocationView,
} from "./registry.js";

export const VERDICTS = ["VALID", "ALTERED", "REVOKED", "UNKNOWN_ISSUER", "UNREADABLE"] as const;
export type Verdict = (typeof VERDICTS)[number];

export type Reason =
  | "INPUT_FORMAT"
  | "ENVELOPE"
  | "CARD_NOT_CANONICAL"
  | "CARD_SCHEMA"
  | "BODY_FORMAT"
  | "BODY_SCHEMA"
  | "SIGNATURE"
  | "KEY_ID_MISMATCH"
  | "BODY_WITHOUT_DIGEST"
  | "BODY_DIGEST"
  | "BODY_RULES"
  | "WITNESS_SIGNATURE"
  | "ISSUER_NOT_FOUND"
  | "KEY_NOT_FOUND"
  | "KEY_NOT_ACTIVE"
  | "RECORD_REVOKED"
  | "KEY_COMPROMISED";

export interface VerifyContext {
  registry: RegistryView;
  revocations: RevocationView;
  /** True when the registry and revocation views come from the device cache. */
  offline: boolean;
  /** Time of the registry snapshot used (shown with every verdict). */
  snapshotAt: string;
}

export interface VerifyResult {
  verdict: Verdict;
  reasons: Reason[];
  trust?: TrustLevel;
  card?: Card;
  issuer?: IssuerInfo;
  key?: KeyInfo;
  revocation?: RevocationInfo;
  bodyChecked: boolean;
  witnessesChecked: boolean;
  offline: boolean;
  snapshotAt: string;
}

/** Input: a verify link, a bare payload, or envelope bytes; optional body (object or canonical text). */
export type VerifyInput = string | Uint8Array;

/**
 * Total function (property 7): every input gets exactly one verdict, nothing throws.
 * Precedence (VER-7): UNREADABLE, ALTERED, UNKNOWN_ISSUER, REVOKED, VALID.
 * A key the registry does not know cannot be used to check the signature, so that
 * case is UNKNOWN_ISSUER, never VALID.
 */
export function verify(input: VerifyInput, ctx: VerifyContext, bodyInput?: unknown): VerifyResult {
  const base = { bodyChecked: false, witnessesChecked: false, offline: ctx.offline, snapshotAt: ctx.snapshotAt };
  try {
    return verifyInner(input, ctx, bodyInput, base);
  } catch {
    return { ...base, verdict: "UNREADABLE", reasons: ["INPUT_FORMAT"] };
  }
}

function verifyInner(
  input: VerifyInput,
  ctx: VerifyContext,
  bodyInput: unknown,
  base: Pick<VerifyResult, "bodyChecked" | "witnessesChecked" | "offline" | "snapshotAt">,
): VerifyResult {
  const unreadable = (r: Reason): VerifyResult => ({ ...base, verdict: "UNREADABLE", reasons: [r] });

  // 1. Decode (UNREADABLE).
  let env: Envelope;
  try {
    env = decodeEnvelope(typeof input === "string" ? envelopeFromInput(input) : input);
  } catch {
    return unreadable(typeof input === "string" ? "INPUT_FORMAT" : "ENVELOPE");
  }
  let cardValue: unknown;
  try {
    cardValue = parseCanonical(fromUtf8(env.cardBytes));
  } catch {
    return unreadable("CARD_NOT_CANONICAL");
  }
  const parsed = cardSchema.safeParse(cardValue);
  if (!parsed.success) return unreadable("CARD_SCHEMA");
  const card = parsed.data;

  let body: Body | undefined;
  if (bodyInput !== undefined) {
    let raw: unknown = bodyInput;
    if (typeof bodyInput === "string") {
      try {
        raw = parseCanonical(bodyInput);
      } catch {
        return unreadable("BODY_FORMAT");
      }
    }
    const pb = bodySchema.safeParse(raw);
    if (!pb.success) return unreadable("BODY_SCHEMA");
    body = pb.data;
  }

  const sig = env.sigs[0]!;
  const sigKeyId = toBase64url(sig.keyId);
  const withCard = { ...base, trust: card.trust, card };
  const altered = (r: Reason, extra: Partial<VerifyResult> = {}): VerifyResult => ({
    ...withCard,
    ...extra,
    verdict: "ALTERED",
    reasons: [r],
  });

  // 2. Find the public key.
  let publicKey: Uint8Array;
  let issuer: IssuerInfo | undefined;
  let key: KeyInfo | undefined;
  if (card.trust === "DECLARED") {
    publicKey = fromBase64url(card.holderKey!);
    if (toBase64url(keyIdOf(publicKey)) !== sigKeyId) return altered("KEY_ID_MISMATCH");
  } else {
    issuer = ctx.registry.issuer(card.issuerId!);
    key = issuer ? ctx.registry.key(card.issuerId!, sigKeyId) : undefined;
    if (!issuer) return { ...withCard, verdict: "UNKNOWN_ISSUER", reasons: ["ISSUER_NOT_FOUND"] };
    if (!key) return { ...withCard, issuer, verdict: "UNKNOWN_ISSUER", reasons: ["KEY_NOT_FOUND"] };
    publicKey = key.publicKey;
  }
  const known = { ...(issuer ? { issuer } : {}), ...(key ? { key } : {}) };

  // 3. Signature and body (ALTERED).
  if (!verifySig(CTX.record, env.cardBytes, sig.sig, publicKey)) return altered("SIGNATURE", known);
  let bodyChecked = false;
  let witnessesChecked = false;
  if (body) {
    if (card.bodyDigest === undefined) return altered("BODY_WITHOUT_DIGEST", known);
    if (bodyDigest(body) !== card.bodyDigest) return altered("BODY_DIGEST", known);
    if (bodyProblems(card, body).length) return altered("BODY_RULES", known);
    if (card.trust === "DECLARED") {
      if (!body.witnesses!.every((w) => witnessValid(card, w))) return altered("WITNESS_SIGNATURE", known);
      witnessesChecked = true;
    }
    bodyChecked = true;
  }
  const checked = { ...withCard, ...known, bodyChecked, witnessesChecked };

  // 4. Key activity on the issue date (UNKNOWN_ISSUER).
  if (key && !keyActiveOn(key, card.issued)) return { ...checked, verdict: "UNKNOWN_ISSUER", reasons: ["KEY_NOT_ACTIVE"] };

  // 5. Revocation (REVOKED).
  if (key?.compromised) return { ...checked, verdict: "REVOKED", reasons: ["KEY_COMPROMISED"] };
  if (card.issuerId !== undefined) {
    const revocation = ctx.revocations.record(card.issuerId, card.id);
    if (revocation) return { ...checked, revocation, verdict: "REVOKED", reasons: ["RECORD_REVOKED"] };
  }

  return { ...checked, verdict: "VALID", reasons: [] };
}
