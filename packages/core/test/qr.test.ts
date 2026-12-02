import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  canonicalize,
  type CardDraft,
  CTX,
  encodeEnvelope,
  envelopeFromInput,
  envelopeToUrl,
  isCoreError,
  issueRecord,
  keyIdOf,
  MAX_URL_CHARS,
  sign,
  toBase64url,
  utf8,
  verify,
} from "../src/index.js";
import { buildWorld, ctxOf, dateArb, evidenceListArb, idArb, runs, typeArb, yearArb } from "./helpers.js";

const world = buildWorld();
const ctx = ctxOf(world);
const { lycee } = world;

// Text that reaches the caps, in 1-, 2-, 3- and 4-byte UTF-8 characters, so the generator
// covers both cards that fit and cards that do not.
const CHAR_SETS = ["A", "é", "中", "😀", "Kreyòl "] as const;
const longText = (max: number) =>
  fc
    .tuple(fc.constantFrom(...CHAR_SETS), fc.integer({ min: 1, max }))
    .map(([c, n]) => [...c.repeat(n)].slice(0, n).join("").trim().normalize("NFC") || "A");

const cardArb = fc
  .record({
    type: typeArb,
    trust: fc.constantFrom("ISSUED", "RECONSTRUCTED"),
    id: idArb,
    issued: dateArb("2001-01-01", "2026-05-31"),
    name: longText(80),
    a: longText(120),
    b: longText(80),
    c: longText(80),
    evidence: longText(140),
    year: yearArb,
  })
  .map((r) => {
    const subject =
      r.type === "DIPLOMA"
        ? { title: r.a, year: r.year }
        : r.type === "TRANSCRIPT"
          ? { level: r.b, fromYear: r.year, toYear: r.year }
          : { place: r.b, mother: r.c, father: r.b };
    return {
      v: 1,
      id: r.id,
      type: r.type,
      trust: r.trust,
      issuerId: lycee.id,
      issued: r.issued,
      holder: { name: r.name, born: "2004-03-02" },
      subject,
      demo: true,
      ...(r.trust === "RECONSTRUCTED" ? { evidence: r.evidence } : {}),
    } as CardDraft;
  });

/** Link length the card would have, signed with the same key, without issueRecord's guard. */
function rawLength(card: CardDraft, body?: object): number {
  const full = body ? { ...card, bodyDigest: "x".repeat(43) } : card;
  const bytes = utf8(canonicalize(full));
  return envelopeToUrl(encodeEnvelope({ sigs: [{ keyId: keyIdOf(lycee.keyA.publicKey), sig: sign(CTX.record, bytes, lycee.keyA) }], cardBytes: bytes })).length;
}

describe("PROPERTY 8: every issued record fits the QR limit and decodes back to the same bytes", () => {
  it("issueRecord either returns a link of at most 900 characters, or refuses with CARD_TOO_LARGE only when the link would be longer", () => {
    let fits = 0;
    let refused = 0;
    fc.assert(
      fc.property(cardArb, evidenceListArb, (card, evidence) => {
        const body = card.trust === "RECONSTRUCTED" ? { v: 1 as const, recordId: card.id, evidence } : undefined;
        try {
          const rec = issueRecord({ card, key: lycee.keyA, ...(body ? { body } : {}) });
          const url = envelopeToUrl(rec.envelope);
          expect(url.length).toBeLessThanOrEqual(MAX_URL_CHARS);
          expect(envelopeFromInput(url)).toEqual(rec.envelope);
          expect(verify(url, ctx, rec.bodyText).verdict).toBe("VALID");
          fits++;
        } catch (e) {
          if (!isCoreError(e, "CARD_TOO_LARGE")) throw e;
          expect(rawLength(card, body)).toBeGreaterThan(MAX_URL_CHARS);
          refused++;
        }
      }),
      runs(),
    );
    // The generator must reach both sides of the limit, or the property proves nothing.
    expect(fits).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(0);
  });

  it("the demo-sized records stay well under the limit", () => {
    const rec = issueRecord({
      key: lycee.keyA,
      card: {
        v: 1,
        id: toBase64url(new Uint8Array(16).fill(6)),
        type: "DIPLOMA",
        trust: "ISSUED",
        issuerId: lycee.id,
        issued: "2019-07-15",
        holder: { name: "Nadège DEMO Pierre", born: "2004-03-02" },
        subject: { title: "Baccalauréat, Philo (DEMO)", year: 2019 },
        demo: true,
      },
    });
    expect(envelopeToUrl(rec.envelope).length).toBeLessThan(600);
  });

  it("a card full of 4-byte characters is refused with a reason a person can act on", () => {
    const big = "😀".repeat(80);
    try {
      issueRecord({
        key: lycee.keyA,
        card: {
          v: 1,
          id: toBase64url(new Uint8Array(16).fill(5)),
          type: "BIRTH_CERTIFICATE",
          trust: "ISSUED",
          issuerId: lycee.id,
          issued: "2019-07-15",
          holder: { name: big, born: "2004-03-02" },
          subject: { place: big, mother: big, father: big },
          demo: true,
        },
      });
      throw new Error("not refused");
    } catch (e) {
      expect(isCoreError(e, "CARD_TOO_LARGE")).toBe(true);
      expect(String(e)).toMatch(/2144 characters \(limit 900\)/);
    }
  });
});
