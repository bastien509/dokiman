import { z } from "zod";
import { fromBase64url } from "./bytes.js";
import { checkCanonicalString } from "./canonical.js";

export const RECORD_TYPES = ["DIPLOMA", "TRANSCRIPT", "BIRTH_CERTIFICATE"] as const;
export const TRUST_LEVELS = ["ISSUED", "RECONSTRUCTED", "DECLARED"] as const;
export type RecordType = (typeof RECORD_TYPES)[number];
export type TrustLevel = (typeof TRUST_LEVELS)[number];

/** Length in Unicode code points (what Python's len() counts), not UTF-16 units. */
export function codePoints(s: string): number {
  let n = 0;
  for (const _ of s) n++;
  return n;
}

function canonicalOk(s: string): boolean {
  try {
    checkCanonicalString(s);
    return true;
  } catch {
    return false;
  }
}

/** Non-empty text, at most `max` code points, NFC, no control characters, no outer spaces. */
export const text = (max: number) =>
  z
    .string()
    .refine((s) => s.length > 0 && codePoints(s) <= max, `1 to ${max} characters`)
    .refine((s) => s.trim() === s, "no leading or trailing spaces")
    .refine(canonicalOk, "NFC text without control characters");

/** base64url of exactly `len` bytes, in its only canonical form. */
export const b64 = (len: number) =>
  z.string().refine((s) => {
    try {
      return fromBase64url(s).length === len;
    } catch {
      return false;
    }
  }, `base64url of ${len} bytes`);

export function isCalendarDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1900 || y > 2100) return false;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

export const isoDate = z.string().refine(isCalendarDate, "date YYYY-MM-DD between 1900 and 2100");
export const year = z.number().int().min(1900).max(2100);
export const issuerId = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,46})[a-z0-9]$/, "issuer ID: a-z, 0-9, -");

const holder = z.strictObject({ name: text(80), born: isoDate });

const common = {
  v: z.literal(1),
  id: b64(16),
  trust: z.enum(TRUST_LEVELS),
  issuerId: issuerId.optional(),
  declaredInstitution: text(80).optional(),
  holderKey: b64(32).optional(),
  issued: isoDate,
  holder,
  evidence: text(140).optional(),
  bodyDigest: b64(32).optional(),
  demo: z.boolean(),
};

const diplomaCard = z.strictObject({
  ...common,
  type: z.literal("DIPLOMA"),
  subject: z.strictObject({ title: text(120), year }),
});
const transcriptCard = z.strictObject({
  ...common,
  type: z.literal("TRANSCRIPT"),
  subject: z.strictObject({ level: text(80), fromYear: year, toYear: year }),
});
const birthCard = z.strictObject({
  ...common,
  type: z.literal("BIRTH_CERTIFICATE"),
  subject: z.strictObject({ place: text(80), mother: text(80).optional(), father: text(80).optional() }),
});

type AnyCard = z.infer<typeof diplomaCard> | z.infer<typeof transcriptCard> | z.infer<typeof birthCard>;

/** Rules that depend on the trust level (REC-8, REC-9, REC-10). */
function trustRules(card: AnyCard, ctx: z.RefinementCtx): void {
  const issue = (message: string) => ctx.addIssue({ code: "custom", message });
  if (card.trust === "DECLARED") {
    if (card.issuerId !== undefined) issue("DECLARED records have no issuerId");
    if (card.holderKey === undefined) issue("DECLARED records carry the holder key");
    if (card.bodyDigest === undefined) issue("DECLARED records need a body with 2 witnesses");
    if (card.evidence !== undefined) issue("evidence is only for RECONSTRUCTED records");
  } else {
    if (card.issuerId === undefined) issue(`${card.trust} records need an issuerId`);
    if (card.holderKey !== undefined) issue("holderKey is only for DECLARED records");
    if (card.declaredInstitution !== undefined) issue("declaredInstitution is only for DECLARED records");
    if (card.trust === "RECONSTRUCTED") {
      if (card.evidence === undefined) issue("RECONSTRUCTED records need an evidence note");
      if (card.bodyDigest === undefined) issue("RECONSTRUCTED records need a body with the evidence list");
    } else if (card.evidence !== undefined) {
      issue("evidence is only for RECONSTRUCTED records");
    }
  }
  if (card.type === "TRANSCRIPT" && card.subject.fromYear > card.subject.toYear) {
    issue("fromYear must not be after toYear");
  }
}

export const cardSchema = z
  .discriminatedUnion("type", [diplomaCard, transcriptCard, birthCard])
  .superRefine(trustRules);
export type Card = z.infer<typeof cardSchema>;
/** A card before signing: the signer computes `bodyDigest` from the body. */
export type CardDraft = Omit<Card, "bodyDigest">;

export const EVIDENCE_KINDS = ["REPORT_CARD_PHOTO", "GRADE_SHEET", "TEACHER_STATEMENT", "REGISTER_PAGE", "OTHER"] as const;

export const witnessSchema = z.strictObject({
  name: text(80),
  relation: text(40),
  contact: text(80),
  key: b64(32),
  sig: b64(64),
});
export type Witness = z.infer<typeof witnessSchema>;

export const bodySchema = z.strictObject({
  v: z.literal(1),
  recordId: b64(16),
  lines: z.array(z.strictObject({ subject: text(80), grade: text(16), year: year.optional() })).max(60).optional(),
  evidence: z
    .array(z.strictObject({ kind: z.enum(EVIDENCE_KINDS), description: text(140), sha256: b64(32) }))
    .min(1)
    .max(20)
    .optional(),
  witnesses: z.array(witnessSchema).length(2).optional(),
});
export type Body = z.infer<typeof bodySchema>;

/** Rules linking a body to its card. Returns problems; empty means consistent. */
export function bodyProblems(card: CardDraft | Card, body: Body): string[] {
  const p: string[] = [];
  if (body.recordId !== card.id) p.push("body recordId differs from card id");
  if (card.trust === "RECONSTRUCTED" && !body.evidence) p.push("RECONSTRUCTED body needs evidence");
  if (card.trust !== "RECONSTRUCTED" && body.evidence) p.push("evidence only for RECONSTRUCTED");
  if (card.trust === "DECLARED") {
    if (!body.witnesses) p.push("DECLARED body needs 2 witnesses");
    else {
      const keys = new Set(body.witnesses.map((w) => w.key));
      if (keys.size !== 2) p.push("witness keys must differ");
      if (card.holderKey !== undefined && keys.has(card.holderKey)) p.push("holder cannot witness");
    }
  } else if (body.witnesses) {
    p.push("witnesses only for DECLARED");
  }
  return p;
}
