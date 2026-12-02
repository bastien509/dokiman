import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  bodyDigest,
  canonicalize,
  type CardDraft,
  CTX,
  describeResult,
  encodeEnvelope,
  envelopeToUrl,
  issueRecord,
  keyFromSecret,
  keyIdOf,
  sign,
  type SigningKey,
  toBase64url,
  utf8,
  verify,
  VERDICTS,
  witnessSign,
} from "../src/index.js";
import {
  buildWorld,
  ctxOf,
  dateArb,
  demoKey,
  evidenceListArb,
  idArb,
  issuerCardArb,
  pub,
  revoke,
  runs,
  textArb,
} from "./helpers.js";

const world = buildWorld();
const ctx = ctxOf(world);
const { lycee, registre } = world;
const holderKey = demoKey("holder Nadège", "holder");
const w1 = demoKey("witness 1", "witness");
const w2 = demoKey("witness 2", "witness");

/** Sign any object as a card, bypassing every issuing rule (what an attacker can do). */
function rawSign(card: unknown, key: SigningKey, keyId = keyIdOf(key.publicKey)): Uint8Array {
  const bytes = utf8(canonicalize(card));
  return encodeEnvelope({ sigs: [{ keyId, sig: sign(CTX.record, bytes, key) }], cardBytes: bytes });
}

function issue(card: CardDraft, key: SigningKey, evidence?: unknown) {
  return issueRecord({
    card,
    key,
    ...(card.trust === "RECONSTRUCTED" ? { body: { v: 1, recordId: card.id, evidence: evidence as never } } : {}),
  });
}

const declaredArb = fc
  .record({ id: idArb, inst: textArb(80), name: textArb(80), issued: dateArb() })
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
        holder: { name: r.name, born: "2004-03-02" },
        subject: { title: "Baccalauréat (DEMO)", year: 2019 },
        demo: true,
      }) as CardDraft,
  );
const witnesses = (card: CardDraft) => [
  witnessSign(card, w1, { name: "Témoin DEMO Un", relation: "teacher", contact: "DEMO 1" }),
  witnessSign(card, w2, { name: "Témoin DEMO De", relation: "neighbour", contact: "DEMO 2" }),
];

describe("PROPERTY 5: trust level cannot be upgraded", () => {
  it("a DECLARED record never renders as institution-confirmed and never shows an issuer", () => {
    fc.assert(
      fc.property(declaredArb, fc.boolean(), (card, withBody) => {
        const body = { v: 1 as const, recordId: card.id, witnesses: witnesses(card) };
        const rec = issueRecord({ card, key: holderKey, body });
        const p = describeResult(verify(rec.envelope, ctx, withBody ? body : undefined));
        expect(p.institutionConfirmed).toBe(false);
        expect(p.issuerName).toBeUndefined();
        expect(p.trustNoticeKey).toBe("trust.DECLARED.notice");
        expect(p.declaredInstitution).toBe(card.declaredInstitution);
        expect(p.witnessNoticeKey === undefined).toBe(withBody);
      }),
      runs(),
    );
  });

  it("re-labelling a DECLARED card as ISSUED by a real issuer and signing with the holder key is never VALID", () => {
    fc.assert(
      fc.property(declaredArb, fc.constantFrom("ISSUED", "RECONSTRUCTED"), (card, trust) => {
        const { holderKey: _h, declaredInstitution: _d, ...rest } = card;
        const forged = { ...rest, trust, issuerId: lycee.id, ...(trust === "RECONSTRUCTED" ? { evidence: "x", bodyDigest: toBase64url(new Uint8Array(32)) } : {}) };
        const r = verify(rawSign(forged, holderKey), ctx);
        expect(r.verdict).toBe("UNKNOWN_ISSUER");
        expect(describeResult(r).institutionConfirmed).toBe(false);
        // Claiming a registered key ID does not help: the signature no longer matches.
        const r2 = verify(rawSign(forged, holderKey, keyIdOf(lycee.keyA.publicKey)), ctx);
        expect(r2.verdict).toBe("ALTERED");
      }),
      runs(),
    );
  });

  it("an ISSUED/RECONSTRUCTED card signed by any key the registry does not list is never VALID", () => {
    fc.assert(
      fc.property(
        issuerCardArb(lycee.id),
        fc.uint8Array({ minLength: 32, maxLength: 32 }),
        evidenceListArb,
        (card, secret, ev) => {
          const stranger = keyFromSecret(secret, { role: "issuer", label: "DEMO stranger", demo: true });
          const r = verify(issue(card, stranger, ev).envelope, ctx);
          expect(r.verdict).toBe("UNKNOWN_ISSUER");
          expect(describeResult(r).institutionConfirmed).toBe(false);
        },
      ),
      runs(),
    );
  });

  it("a registered key outside its active window gives UNKNOWN_ISSUER, never VALID", () => {
    fc.assert(
      fc.property(
        issuerCardArb(lycee.id, { issued: fc.oneof(dateArb("1950-01-01", "1999-12-31"), dateArb("2026-06-01", "2030-12-31")) }),
        evidenceListArb,
        (card, ev) => {
          const r = verify(issue(card, lycee.keyA, ev).envelope, ctx);
          expect(r.verdict).toBe("UNKNOWN_ISSUER");
          expect(r.reasons).toEqual(["KEY_NOT_ACTIVE"]);
        },
      ),
      runs(),
    );
  });
});

describe("PROPERTY 6: revocation wins", () => {
  it("a revoked record is REVOKED whatever else is true", () => {
    fc.assert(
      fc.property(issuerCardArb(lycee.id, { issued: dateArb("2001-01-01", "2026-05-31") }), evidenceListArb, (card, ev) => {
        const rec = issue(card, lycee.keyA, ev);
        const w2 = revoke(world, lycee.id, lycee.keyB, card.id);
        const r = verify(rec.envelope, ctxOf(w2));
        expect(r.verdict).toBe("REVOKED");
        expect(r.revocation?.reason).toBe("SUPERSEDED");
        expect(describeResult(r).institutionConfirmed).toBe(false);
      }),
      runs(),
    );
  });

  it("every record signed by a key revoked as COMPROMISED is REVOKED, before or after the compromise date", () => {
    fc.assert(
      fc.property(issuerCardArb(registre.id, { issued: dateArb("2000-01-01", "2030-12-31") }), evidenceListArb, (card, ev) => {
        const r = verify(issue(card, registre.keyC, ev).envelope, ctx);
        expect(r.verdict).toBe("REVOKED");
        expect(r.reasons).toEqual(["KEY_COMPROMISED"]);
      }),
      runs(),
    );
  });

  it("a key retired by rotation keeps its earlier records VALID; the new key covers later ones", () => {
    fc.assert(
      fc.property(
        issuerCardArb(lycee.id, { issued: dateArb("2000-01-01", "2026-05-31") }),
        issuerCardArb(lycee.id, { issued: dateArb("2026-06-01", "2030-12-31") }),
        evidenceListArb,
        (before, after, ev) => {
          expect(verify(issue(before, lycee.keyA, ev).envelope, ctx).verdict).toBe("VALID");
          expect(verify(issue(after, lycee.keyB, ev).envelope, ctx).verdict).toBe("VALID");
          expect(verify(issue(after, lycee.keyA, ev).envelope, ctx).verdict).toBe("UNKNOWN_ISSUER");
        },
      ),
      runs(),
    );
  });

  it("a revocation for one issuer does not touch another issuer's record with the same ID", () => {
    const card = { v: 1, id: toBase64url(new Uint8Array(16).fill(3)), type: "DIPLOMA", trust: "ISSUED", issuerId: registre.id, issued: "2026-08-01", holder: { name: "DEMO", born: "2004-03-02" }, subject: { title: "DEMO", year: 2026 }, demo: true } as CardDraft;
    const w2 = revoke(world, lycee.id, lycee.keyB, card.id);
    expect(verify(issue(card, registre.keyD).envelope, ctxOf(w2)).verdict).toBe("VALID");
  });
});

describe("PROPERTY 7: verify() is total", () => {
  const goodRec = issue(
    { v: 1, id: toBase64url(new Uint8Array(16).fill(1)), type: "DIPLOMA", trust: "ISSUED", issuerId: lycee.id, issued: "2019-07-15", holder: { name: "Nadège DEMO", born: "2004-03-02" }, subject: { title: "DEMO", year: 2019 }, demo: true } as CardDraft,
    lycee.keyA,
  );
  const goodUrl = envelopeToUrl(goodRec.envelope);
  const check = (input: string | Uint8Array, body?: unknown) => {
    const r = verify(input, ctx, body);
    expect(VERDICTS).toContain(r.verdict);
    expect(typeof r.offline).toBe("boolean");
    return r;
  };

  it("arbitrary strings", () => {
    fc.assert(fc.property(fc.string({ unit: "binary", maxLength: 5000 }), (s) => void check(s)), runs());
  });
  it("arbitrary bytes, and bytes that look like a v1 envelope", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 3000 }), fc.boolean(), (b, prefix) => {
        const input = prefix ? new Uint8Array([1, 1, ...b]) : b;
        const r = check(input);
        if (!prefix) expect(r.verdict).toBe("UNREADABLE");
      }),
      runs(),
    );
  });
  it("links with injected markup, wrong versions, truncation and padding", () => {
    fc.assert(
      fc.property(fc.nat(goodUrl.length), fc.string({ maxLength: 40 }), fc.constantFrom("", "<script>", "=", "%00", " ", "#"), (cut, junk, inj) => {
        check(goodUrl.slice(0, cut) + inj + junk);
        check(goodUrl + inj);
        const env = goodRec.envelope.slice();
        env[0] = 2;
        expect(check(env).verdict).toBe("UNREADABLE");
      }),
      runs(),
    );
  });
  it("arbitrary bodies offered with a valid record", () => {
    fc.assert(
      // `undefined` means "no body offered", which is VALID; found by this property on its first run.
      fc.property(fc.anything({ maxDepth: 3 }).filter((b) => b !== undefined), (body) => {
        const r = check(goodRec.envelope, body);
        expect(r.verdict).not.toBe("VALID");
      }),
      runs(),
    );
  });
  it("a card with injected markup in its text is still just text in the presentation", () => {
    const card = { v: 1, id: toBase64url(new Uint8Array(16).fill(2)), type: "DIPLOMA", trust: "ISSUED", issuerId: lycee.id, issued: "2019-07-15", holder: { name: "<img src=x onerror=alert(1)>", born: "2004-03-02" }, subject: { title: "</b>DEMO", year: 2019 }, demo: true } as CardDraft;
    const r = check(issue(card, lycee.keyA).envelope);
    expect(r.verdict).toBe("VALID");
    expect(r.card?.holder.name).toBe("<img src=x onerror=alert(1)>");
    expect(describeResult(r).verdictKey).toBe("verdict.VALID");
  });
});

describe("verdict precedence and presentation (examples)", () => {
  const card: CardDraft = { v: 1, id: toBase64url(new Uint8Array(16).fill(4)), type: "TRANSCRIPT", trust: "RECONSTRUCTED", issuerId: lycee.id, issued: "2026-03-01", holder: { name: "Nadège DEMO", born: "2004-03-02" }, subject: { level: "Secondaire (DEMO)", fromYear: 2015, toYear: 2019 }, evidence: "Report card photo (DEMO)", demo: true };
  const evidence = [{ kind: "REPORT_CARD_PHOTO" as const, description: "DEMO", sha256: toBase64url(new Uint8Array(32)) }];
  const rec = issue(card, lycee.keyA, evidence);

  it("UNREADABLE beats everything", () => {
    expect(verify("not a link", ctx).verdict).toBe("UNREADABLE");
    expect(verify(rec.envelope, ctx, "{bad json").verdict).toBe("UNREADABLE");
  });
  it("ALTERED beats UNKNOWN_ISSUER (key not active) and REVOKED", () => {
    const old = issue({ ...card, issued: "2027-01-01" }, lycee.keyA, evidence);
    const bad = old.envelope.slice();
    bad[20] = bad[20]! ^ 1; // inside the signature
    const w2 = revoke(world, lycee.id, lycee.keyB, card.id);
    expect(verify(bad, ctxOf(w2)).verdict).toBe("ALTERED");
  });
  it("UNKNOWN_ISSUER beats REVOKED", () => {
    const late = issue({ ...card, issued: "2027-01-01" }, lycee.keyA, evidence);
    const w2 = revoke(world, lycee.id, lycee.keyB, card.id);
    expect(verify(late.envelope, ctxOf(w2)).verdict).toBe("UNKNOWN_ISSUER");
  });
  it("a forged witness with a re-bound body and a holder signature is ALTERED", () => {
    const dcard = { v: 1, id: toBase64url(new Uint8Array(16).fill(5)), type: "BIRTH_CERTIFICATE", trust: "DECLARED", holderKey: pub(holderKey), issued: "2026-03-02", holder: { name: "Nadège DEMO", born: "2004-03-02" }, subject: { place: "DEMO" }, demo: true } as CardDraft;
    const ws = witnesses(dcard);
    ws[1] = { ...ws[1]!, sig: ws[0]!.sig }; // witness 2 "signs" with witness 1's signature
    const body = { v: 1 as const, recordId: dcard.id, witnesses: ws };
    const env = rawSign({ ...dcard, bodyDigest: bodyDigest(body) }, holderKey);
    expect(verify(env, ctx).verdict).toBe("VALID"); // card alone: holder signature is fine
    const r = verify(env, ctx, body);
    expect(r.verdict).toBe("ALTERED");
    expect(r.reasons).toEqual(["WITNESS_SIGNATURE"]);
  });
  it("RECONSTRUCTED shows evidence and its notice; DEMO banner and offline notice are set", () => {
    const p = describeResult(verify(rec.envelope, ctxOf(world, true), rec.body));
    expect(p).toMatchObject({
      verdictKey: "verdict.VALID",
      trustKey: "trust.RECONSTRUCTED",
      trustNoticeKey: "trust.RECONSTRUCTED.notice",
      evidenceNote: "Report card photo (DEMO)",
      institutionConfirmed: true,
      issuerName: "Lycée DEMO Soleil",
      demoBanner: true,
      offlineNoticeKey: "verify.offlineSnapshot",
      snapshotAt: world.registryHead.at,
    });
  });
  it("an ALTERED record does not show the registry name of the claimed issuer", () => {
    const bad = rec.envelope.slice();
    bad[30] = bad[30]! ^ 1;
    const p = describeResult(verify(bad, ctx));
    expect(p.verdictKey).toBe("verdict.ALTERED");
    expect(p.issuerName).toBeUndefined();
    expect(p.institutionConfirmed).toBe(false);
  });
});
