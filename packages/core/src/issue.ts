import { fromBase64url, toBase64url, utf8 } from "./bytes.js";
import { canonicalize } from "./canonical.js";
import { CTX, keyIdOf, sha256, sign, type SigningKey, verifySig } from "./crypto.js";
import { encodeEnvelope, envelopeToUrl, MAX_URL_CHARS } from "./envelope.js";
import { CoreError } from "./errors.js";
import { type Body, bodyProblems, bodySchema, type Card, type CardDraft, cardSchema, type Witness } from "./record.js";

export interface SignedRecord {
  card: Card;
  cardText: string;
  envelope: Uint8Array;
  body?: Body;
  bodyText?: string;
}

/** What a witness signs: SHA-256 of the canonical card without `bodyDigest`. */
export function witnessMessage(card: CardDraft | Card): Uint8Array {
  const { bodyDigest: _omit, ...core } = card as Card;
  return sha256(utf8(canonicalize(core)));
}

export function witnessSign(
  card: CardDraft,
  key: SigningKey,
  who: { name: string; relation: string; contact: string },
): Witness {
  if (key.role !== "witness") throw new CoreError("KEY_ROLE", "witness key required");
  return {
    ...who,
    key: toBase64url(key.publicKey),
    sig: toBase64url(sign(CTX.witness, witnessMessage(card), key)),
  };
}

export function witnessValid(card: CardDraft | Card, w: Witness): boolean {
  return verifySig(CTX.witness, witnessMessage(card), fromBase64url(w.sig), fromBase64url(w.key));
}

export function bodyDigest(body: Body): string {
  return toBase64url(sha256(utf8(canonicalize(body))));
}

/**
 * Validate, bind the body, and sign. Enforces: issuer keys never sign DECLARED records
 * (ISS-6); holder keys sign only their own DECLARED records (REC-9); a DEMO key only
 * signs cards marked `demo: true` (REC-7); witness signatures are checked before signing.
 */
export function issueRecord(input: { card: CardDraft; body?: Body; key: SigningKey }): SignedRecord {
  const { key } = input;
  if (key.demo && !key.label.includes("DEMO")) throw new CoreError("DEMO_RULE", "demo key label lacks DEMO");
  if (key.demo && input.card.demo !== true) throw new CoreError("DEMO_RULE", "DEMO key signs only demo cards");

  if (key.role === "issuer") {
    if (input.card.trust === "DECLARED") throw new CoreError("KEY_ROLE", "issuer keys cannot sign DECLARED records");
  } else if (key.role === "holder") {
    if (input.card.trust !== "DECLARED") throw new CoreError("KEY_ROLE", "holder keys sign DECLARED records only");
    if (input.card.holderKey !== toBase64url(key.publicKey)) throw new CoreError("KEY_MISMATCH", "holderKey is not this key");
  } else {
    throw new CoreError("KEY_ROLE", `${key.role} keys do not sign records`);
  }

  let draft: Record<string, unknown> = { ...input.card };
  delete draft.bodyDigest;
  let body: Body | undefined;
  let bodyText: string | undefined;
  if (input.body !== undefined) {
    const parsed = bodySchema.safeParse(input.body);
    if (!parsed.success) throw new CoreError("SCHEMA_INVALID", parsed.error.issues.map((i) => i.message).join("; "));
    body = parsed.data;
    const problems = bodyProblems(input.card, body);
    if (problems.length) throw new CoreError("BODY_MISMATCH", problems.join("; "));
    if (body.witnesses && !body.witnesses.every((w) => witnessValid(input.card, w))) {
      throw new CoreError("BODY_MISMATCH", "a witness signature does not verify");
    }
    bodyText = canonicalize(body);
    draft = { ...draft, bodyDigest: bodyDigest(body) };
  }

  const parsedCard = cardSchema.safeParse(draft);
  if (!parsedCard.success) {
    throw new CoreError("SCHEMA_INVALID", parsedCard.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  const card = parsedCard.data;
  const cardText = canonicalize(card);
  const sig = sign(CTX.record, utf8(cardText), key);
  const envelope = encodeEnvelope({ sigs: [{ keyId: keyIdOf(key.publicKey), sig }], cardBytes: utf8(cardText) });
  const urlLength = envelopeToUrl(envelope).length;
  if (urlLength > MAX_URL_CHARS) {
    throw new CoreError("CARD_TOO_LARGE", `the verification link would be ${urlLength} characters (limit ${MAX_URL_CHARS}); shorten the text fields`);
  }
  return { card, cardText, envelope, ...(body ? { body, bodyText } : {}) };
}
