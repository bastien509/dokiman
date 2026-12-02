import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type Body,
  type CardDraft,
  decodeEnvelope,
  envelopeFromInput,
  envelopeToUrl,
  fromBase64url,
  isCoreError,
  issueRecord,
  keyFromSecret,
  toBase64url,
  verify,
  VERIFY_URL_PREFIX,
  witnessSign,
} from "../src/index.js";
import { buildWorld, ctxOf, dateArb, demoKey, evidenceListArb, idArb, issuerCardArb, linesArb, pub, runs, textArb } from "./helpers.js";

const world = buildWorld();
const ctx = ctxOf(world);
const { lycee } = world;
// Key A is active 2000-01-01 .. 2026-05-31; records in that window verify as VALID.
const activeCard = issuerCardArb(lycee.id, { issued: dateArb("2001-01-01", "2026-05-31") });

function signIssuer(card: CardDraft, evidence: Body["evidence"], lines: Body["lines"]) {
  const body: Body | undefined =
    card.trust === "RECONSTRUCTED"
      ? { v: 1, recordId: card.id, evidence, ...(lines?.length ? { lines } : {}) }
      : lines?.length
        ? { v: 1, recordId: card.id, lines }
        : undefined;
  return issueRecord({ card, key: lycee.keyA, ...(body ? { body } : {}) });
}

export const holderKey = demoKey("holder Nadège", "holder");
export const w1 = demoKey("witness 1", "witness");
export const w2 = demoKey("witness 2", "witness");
const declaredCardArb = fc
  .record({ id: idArb, inst: textArb(80), name: textArb(80), born: dateArb("1950-01-01", "2010-12-31"), issued: dateArb() })
  .map(
    (r) =>
      ({
        v: 1,
        id: r.id,
        type: "DIPLOMA",
        trust: "DECLARED",
        declaredInstitution: r.inst,
        holderKey: pub(holderKey),
        issued: r.issued,
        holder: { name: r.name, born: r.born },
        subject: { title: "Baccalauréat (DEMO)", year: 2019 },
        demo: true,
      }) as CardDraft,
  );

function signDeclared(card: CardDraft) {
  const witnesses = [
    witnessSign(card, w1, { name: "Témoin DEMO Un", relation: "teacher", contact: "+000 DEMO 1" }),
    witnessSign(card, w2, { name: "Témoin DEMO De", relation: "neighbour", contact: "+000 DEMO 2" }),
  ];
  return issueRecord({ card, key: holderKey, body: { v: 1, recordId: card.id, witnesses } });
}

describe("PROPERTY 1: sign then verify succeeds; any change fails", () => {
  it("issuer records signed by an active registered key are VALID (with and without body)", () => {
    fc.assert(
      fc.property(activeCard, evidenceListArb, linesArb, (card, evidence, lines) => {
        const rec = signIssuer(card, evidence, lines);
        expect(verify(rec.envelope, ctx).verdict).toBe("VALID");
        expect(verify(envelopeToUrl(rec.envelope), ctx).verdict).toBe("VALID");
        if (rec.body) {
          const withBody = verify(rec.envelope, ctx, rec.bodyText);
          expect(withBody.verdict).toBe("VALID");
          expect(withBody.bodyChecked).toBe(true);
        }
      }),
      runs(),
    );
  });

  it("DECLARED records signed by the holder, with 2 witnesses, are VALID and witnesses are checked", () => {
    fc.assert(
      fc.property(declaredCardArb, (card) => {
        const rec = signDeclared(card);
        const r = verify(rec.envelope, ctx, rec.body);
        expect(r.verdict).toBe("VALID");
        expect(r.witnessesChecked).toBe(true);
        expect(verify(rec.envelope, ctx).witnessesChecked).toBe(false);
      }),
      runs(),
    );
  });

  it("changing any byte of the envelope (signature, key ID or card) is never VALID", () => {
    fc.assert(
      fc.property(activeCard, evidenceListArb, fc.nat(), fc.integer({ min: 1, max: 255 }), (card, ev, pos, mask) => {
        const rec = signIssuer(card, ev, []);
        const bad = rec.envelope.slice();
        const i = pos % bad.length;
        bad[i] = bad[i]! ^ mask;
        expect(verify(bad, ctx).verdict).not.toBe("VALID");
      }),
      runs(),
    );
  });

  it("changing any character of the link payload is never VALID", () => {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    fc.assert(
      fc.property(activeCard, evidenceListArb, fc.nat(), fc.nat(63), (card, ev, pos, c) => {
        const url = envelopeToUrl(signIssuer(card, ev, []).envelope);
        const payload = url.slice(VERIFY_URL_PREFIX.length);
        const i = pos % payload.length;
        if (payload[i] === alphabet[c]) return;
        const bad = VERIFY_URL_PREFIX + payload.slice(0, i) + alphabet[c] + payload.slice(i + 1);
        expect(verify(bad, ctx).verdict).not.toBe("VALID");
      }),
      runs(),
    );
  });

  it("changing any byte of a body is never VALID", () => {
    fc.assert(
      fc.property(
        issuerCardArb(lycee.id, { trust: "RECONSTRUCTED", issued: dateArb("2001-01-01", "2026-05-31") }),
        evidenceListArb,
        fc.nat(),
        fc.integer({ min: 1, max: 255 }),
        (card, ev, pos, mask) => {
          const rec = signIssuer(card, ev, []);
          const bytes = new TextEncoder().encode(rec.bodyText!);
          const i = pos % bytes.length;
          bytes[i] = bytes[i]! ^ mask;
          let text: string;
          try {
            text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
          } catch {
            return; // not even text: cannot be offered as a body string
          }
          expect(verify(rec.envelope, ctx, text).verdict).not.toBe("VALID");
        },
      ),
      runs(),
    );
  });

  // A forged witness with a re-bound body is tested with a raw signer in verify.test.ts.
  it("a changed witness signature is refused at signing and ALTERED at verification", () => {
    fc.assert(
      fc.property(declaredCardArb, fc.nat(63), fc.integer({ min: 1, max: 255 }), fc.boolean(), (card, pos, mask, first) => {
        const rec = signDeclared(card);
        const ws = rec.body!.witnesses!.map((w) => ({ ...w }));
        const w = ws[first ? 0 : 1]!;
        const sig = fromBase64url(w.sig);
        sig[pos] = sig[pos]! ^ mask;
        w.sig = toBase64url(sig);
        let refused = false;
        try {
          issueRecord({ card, key: holderKey, body: { ...rec.body!, witnesses: ws } });
        } catch (e) {
          refused = isCoreError(e, "BODY_MISMATCH");
        }
        expect(refused).toBe(true);
        expect(verify(rec.envelope, ctx, { ...rec.body!, witnesses: ws }).verdict).toBe("ALTERED");
      }),
      runs(),
    );
  });
});

describe("exhaustive single-bit sweep over one record of each trust level", () => {
  const issued = issueRecord({
    key: lycee.keyA,
    card: {
      v: 1,
      id: toBase64url(new Uint8Array(16).fill(7)),
      type: "DIPLOMA",
      trust: "ISSUED",
      issuerId: lycee.id,
      issued: "2019-07-15",
      holder: { name: "Nadège DEMO Pierre", born: "2004-03-02" },
      subject: { title: "Baccalauréat, Philo (DEMO)", year: 2019 },
      demo: true,
    },
  });
  const cardR: CardDraft = {
    v: 1,
    id: toBase64url(new Uint8Array(16).fill(8)),
    type: "TRANSCRIPT",
    trust: "RECONSTRUCTED",
    issuerId: lycee.id,
    issued: "2026-03-01",
    holder: { name: "Nadège DEMO Pierre", born: "2004-03-02" },
    subject: { level: "Secondaire (DEMO)", fromYear: 2015, toYear: 2019 },
    evidence: "Photo of 2019 report card; teacher grade sheet",
    demo: true,
  };
  const reconstructed = issueRecord({
    key: lycee.keyA,
    card: cardR,
    body: {
      v: 1,
      recordId: cardR.id,
      evidence: [{ kind: "REPORT_CARD_PHOTO", description: "Report card 2019 (DEMO)", sha256: toBase64url(new Uint8Array(32)) }],
    },
  });
  const declared = signDeclared({
    v: 1,
    id: toBase64url(new Uint8Array(16).fill(9)),
    type: "BIRTH_CERTIFICATE",
    trust: "DECLARED",
    declaredInstitution: "Lycée DEMO Soleil",
    holderKey: pub(holderKey),
    issued: "2026-03-02",
    holder: { name: "Nadège DEMO Pierre", born: "2004-03-02" },
    subject: { place: "Port-au-Prince (DEMO)" },
    demo: true,
  });

  it.each([
    ["ISSUED", issued],
    ["RECONSTRUCTED", reconstructed],
    ["DECLARED", declared],
  ])("%s: every one of the 8 bit flips at every byte is not VALID", (_n, rec) => {
    expect(verify(rec.envelope, ctx).verdict).toBe("VALID");
    let checked = 0;
    for (let i = 0; i < rec.envelope.length; i++) {
      for (let bit = 0; bit < 8; bit++) {
        const bad = rec.envelope.slice();
        bad[i] = bad[i]! ^ (1 << bit);
        const v = verify(bad, ctx).verdict;
        if (v === "VALID") throw new Error(`byte ${i} bit ${bit} still VALID`);
        checked++;
      }
    }
    expect(checked).toBe(rec.envelope.length * 8);
  });
});

describe("issuing rules (examples)", () => {
  const base: CardDraft = {
    v: 1,
    id: toBase64url(new Uint8Array(16)),
    type: "DIPLOMA",
    trust: "ISSUED",
    issuerId: lycee.id,
    issued: "2019-07-15",
    holder: { name: "Nadège DEMO Pierre", born: "2004-03-02" },
    subject: { title: "Baccalauréat (DEMO)", year: 2019 },
    demo: true,
  };
  const code = (f: () => unknown) => {
    try {
      f();
      return "OK";
    } catch (e) {
      return isCoreError(e) ? e.code : String(e);
    }
  };

  it("an issuer key cannot sign a DECLARED record (ISS-6)", () => {
    expect(code(() => issueRecord({ key: lycee.keyA, card: { ...base, trust: "DECLARED" } }))).toBe("KEY_ROLE");
  });
  it("a holder key signs only DECLARED records with its own holderKey (REC-9)", () => {
    expect(code(() => issueRecord({ key: holderKey, card: base }))).toBe("KEY_ROLE");
    const other = demoKey("someone else", "holder");
    expect(
      code(() =>
        issueRecord({
          key: holderKey,
          card: { ...base, trust: "DECLARED", issuerId: undefined, holderKey: pub(other) } as unknown as CardDraft,
        }),
      ),
    ).toBe("KEY_MISMATCH");
  });
  it("a DEMO key signs only demo cards; a demo key without DEMO in its label is refused (REC-7)", () => {
    expect(code(() => issueRecord({ key: lycee.keyA, card: { ...base, demo: false } }))).toBe("DEMO_RULE");
    const badLabel = keyFromSecret(new Uint8Array(32).fill(1), { role: "issuer", label: "school key", demo: true });
    expect(code(() => issueRecord({ key: badLabel, card: base }))).toBe("DEMO_RULE");
  });
  it("RECONSTRUCTED needs an evidence note and an evidence body (REC-8)", () => {
    expect(code(() => issueRecord({ key: lycee.keyA, card: { ...base, trust: "RECONSTRUCTED" } }))).toBe("SCHEMA_INVALID");
    expect(
      code(() => issueRecord({ key: lycee.keyA, card: { ...base, trust: "RECONSTRUCTED", evidence: "photo" } })),
    ).toBe("SCHEMA_INVALID");
  });
  it("DECLARED cards cannot name an issuer, only a declared institution (REC-10)", () => {
    const card = { ...base, trust: "DECLARED", holderKey: pub(holderKey) } as CardDraft;
    expect(code(() => signDeclared(card))).toBe("SCHEMA_INVALID");
  });
  it("unknown keys, too-long text and floats are rejected", () => {
    expect(code(() => issueRecord({ key: lycee.keyA, card: { ...base, extra: 1 } as CardDraft }))).toBe("SCHEMA_INVALID");
    expect(
      code(() => issueRecord({ key: lycee.keyA, card: { ...base, holder: { name: "x".repeat(81), born: "2004-03-02" } } })),
    ).toBe("SCHEMA_INVALID");
    expect(
      code(() => issueRecord({ key: lycee.keyA, card: { ...base, subject: { title: "t", year: 2019.5 } } })),
    ).toBe("SCHEMA_INVALID");
  });
  it("text caps count code points, as Python's len() does", () => {
    const name = "😀".repeat(80); // 80 code points, 160 UTF-16 units
    expect(code(() => issueRecord({ key: lycee.keyA, card: { ...base, holder: { name, born: "2004-03-02" } } }))).toBe("OK");
  });
  it("envelope v1 decodes and the link parser accepts link or bare payload only", () => {
    const rec = issueRecord({ key: lycee.keyA, card: base });
    expect(decodeEnvelope(rec.envelope).sigs).toHaveLength(1);
    const url = envelopeToUrl(rec.envelope);
    expect(envelopeFromInput(url)).toEqual(rec.envelope);
    expect(envelopeFromInput(url.slice(VERIFY_URL_PREFIX.length))).toEqual(rec.envelope);
    expect(code(() => envelopeFromInput(`javascript:alert(1)#${url}`))).toBe("ENVELOPE_INVALID");
    expect(code(() => envelopeFromInput("http://dokiman.amah.ai/v#AAAA"))).toBe("ENVELOPE_INVALID");
  });
});
