/**
 * Shared test vectors (DSK-3). Everything here is deterministic: keys come from public
 * seed strings, Ed25519 signatures are deterministic, times are fixed. The Python desk
 * must reproduce every canonical text, signature, envelope and log hash byte for byte.
 * These keys are PUBLIC TEST KEYS for DEMO data only. Never use them for anything else.
 */
import {
  type Body,
  canonicalize,
  type CardDraft,
  CTX,
  domainMessage,
  emptyHead,
  envelopeToUrl,
  type Head,
  headAfter,
  issueRecord,
  issuerSign,
  keyFromSecret,
  keyIdOf,
  type KeyRole,
  type LogEntry,
  makeEntry,
  parseCanonical,
  registryView,
  replayRegistry,
  replayRevocations,
  revocationView,
  sha256,
  signHead,
  type SignedRecord,
  type SigningKey,
  toBase64url,
  toHex,
  utf8,
  verify,
  witnessSign,
} from "../src/index.js";

const seedOf = (name: string) => sha256(utf8(`dokiman test vector key: ${name}`));
function key(name: string, role: KeyRole) {
  return keyFromSecret(seedOf(name), { role, label: `DEMO ${name}`, demo: true });
}
const kid = (k: SigningKey) => toBase64url(keyIdOf(k.publicKey));
const pub = (k: SigningKey) => toBase64url(k.publicKey);
const id = (n: number) => toBase64url(new Uint8Array(16).fill(n));

export function buildVectors() {
  const keys = {
    operator: key("operator", "operator"),
    lyceeA: key("lycee-demo-soleil A", "issuer"),
    lyceeB: key("lycee-demo-soleil B", "issuer"),
    holder: key("holder DEMO Nadege", "holder"),
    witness1: key("witness DEMO 1", "witness"),
    witness2: key("witness DEMO 2", "witness"),
  };
  const issuerId = "lycee-demo-soleil";

  // ---- canonical encoding ----
  const canonicalValid = [
    { name: "sorted keys, no spaces", input: '{ "b": 1, "a": [true, false, -7] }' },
    { name: "Kreyòl and French accents (NFC)", input: '{"text":"Kreyòl, lekòl, élève, Pétion-Ville"}' },
    { name: "quote and backslash are escaped", input: '{"t":"say \\"bonjou\\" \\\\ ok"}' },
    { name: "non-BMP character kept as is", input: '{"e":"\\ud83d\\ude00 DEMO"}' },
    { name: "nested objects and arrays", input: '{"z":{"y":[{"b":2,"a":1}],"x":"é"},"a":0}' },
    { name: "largest safe integer", input: '{"n":9007199254740991,"m":-9007199254740991}' },
    { name: "escaped slash and unicode escapes become plain characters", input: '{"s":"a\\/b \\u00e9"}' },
  ].map((v) => ({ ...v, canonical: canonicalize(JSON.parse(v.input)) }));
  const canonicalInvalid = [
    { name: "float", input: '{"a":1.5}' },
    { name: "unsafe integer", input: '{"a":9007199254740992}' },
    { name: "null", input: '{"a":null}' },
    { name: "string not NFC (o + combining grave)", input: '{"a":"Kreyo\\u0300l"}' },
    { name: "control character", input: '{"a":"line\\nbreak"}' },
    { name: "C1 control character", input: '{"a":"x\\u0085"}' },
    { name: "lone surrogate", input: '{"a":"\\ud800"}' },
    { name: "key with a dash", input: '{"a-b":1}' },
    { name: "key starting with underscore", input: '{"_a":1}' },
    { name: "nesting deeper than 8", input: "[[[[[[[[[[1]]]]]]]]]]" },
  ];
  // Texts that parseCanonical (strict parsing of signed bytes) must refuse in every
  // implementation. `1.0` is here, not above: JSON.parse reads it as the integer 1 while
  // Python's json.loads reads a float, so only the strict text check is portable.
  const parseInvalid = [
    { name: "integer written as 1.0", input: '{"a":1.0}' },
    { name: "exponent", input: '{"a":1e2}' },
    { name: "keys out of order", input: '{"b":1,"a":2}' },
    { name: "duplicate key", input: '{"a":1,"a":2}' },
    { name: "needless unicode escape", input: '{"a":"\\u0041"}' },
    { name: "whitespace", input: '{"a": 1}' },
    { name: "leading space", input: ' {"a":1}' },
  ];
  for (const v of parseInvalid) {
    let threw = false;
    try {
      parseCanonical(v.input);
    } catch {
      threw = true;
    }
    if (!threw) throw new Error(`parse-invalid vector accepted: ${v.name}`);
  }
  for (const v of canonicalInvalid) {
    let threw = false;
    try {
      canonicalize(JSON.parse(v.input));
    } catch {
      threw = true;
    }
    if (!threw) throw new Error(`invalid canonical vector accepted: ${v.name}`);
  }

  // ---- registry and revocation logs ----
  const registry: LogEntry[] = [];
  let head: Head = emptyHead("registry");
  const push = (list: LogEntry[], h: Head, op: string, data: Record<string, unknown>, at: string, issuerSig?: string) => {
    const e = makeEntry(h, { op, data: data as never, at, ...(issuerSig ? { issuerSig } : {}) }, keys.operator);
    list.push(e);
    return headAfter(e);
  };
  head = push(registry, head, "ISSUER_ADD", { issuerId, name: "Lycée DEMO Soleil", kind: "SCHOOL", country: "HT", demo: true }, "2026-01-10T12:00:00Z");
  head = push(registry, head, "KEY_ADD", { issuerId, keyId: kid(keys.lyceeA), publicKey: pub(keys.lyceeA), validFrom: "2000-01-01", label: keys.lyceeA.label }, "2026-01-10T12:01:00Z");
  const rotate = { issuerId, oldKeyId: kid(keys.lyceeA), newKeyId: kid(keys.lyceeB), publicKey: pub(keys.lyceeB), validFrom: "2026-06-01", label: keys.lyceeB.label };
  head = push(registry, head, "KEY_ROTATE", rotate, "2026-06-01T09:00:00Z", issuerSign("registry", "KEY_ROTATE", rotate, keys.lyceeA));
  const registryHead = head;

  const revocations: LogEntry[] = [];
  const revokeData = { issuerId, recordId: id(4), keyId: kid(keys.lyceeB), reason: "SUPERSEDED" };
  const revocationHead = push(
    revocations,
    emptyHead("revocations"),
    "RECORD_REVOKE",
    revokeData,
    "2026-08-01T10:00:00Z",
    issuerSign("revocations", "RECORD_REVOKE", revokeData, keys.lyceeB),
  );

  const reg = replayRegistry(registry, keys.operator.publicKey);
  if (!reg.ok) throw new Error(`vector registry invalid: ${reg.failure}`);
  const rev = replayRevocations(revocations, keys.operator.publicKey, reg.state);
  if (!rev.ok) throw new Error(`vector revocations invalid: ${rev.failure}`);
  const ctx = { registry: registryView(reg.state), revocations: revocationView(rev.state), offline: false, snapshotAt: registryHead.at };

  // ---- records ----
  const holder = { name: "Nadège DEMO Pierre", born: "2004-03-02" };
  const diploma: CardDraft = { v: 1, id: id(1), type: "DIPLOMA", trust: "ISSUED", issuerId, issued: "2019-07-15", holder, subject: { title: "Baccalauréat, série Philo (DEMO)", year: 2019 }, demo: true };
  const transcript: CardDraft = {
    v: 1,
    id: id(2),
    type: "TRANSCRIPT",
    trust: "RECONSTRUCTED",
    issuerId,
    issued: "2026-03-01",
    holder,
    subject: { level: "Secondaire, Rhéto et Philo (DEMO)", fromYear: 2017, toYear: 2019 },
    evidence: "Photo of the 2019 report card and the teacher's grade sheet (DEMO)",
    demo: true,
  };
  const transcriptBody: Body = {
    v: 1,
    recordId: id(2),
    lines: [
      { subject: "Mathématiques", grade: "14/20", year: 2019 },
      { subject: "Kreyòl", grade: "16/20", year: 2019 },
    ],
    evidence: [
      { kind: "REPORT_CARD_PHOTO", description: "Report card 2019, photo from the holder's phone (DEMO)", sha256: toBase64url(sha256(utf8("DEMO evidence 1"))) },
      { kind: "GRADE_SHEET", description: "Teacher's grade sheet, Philo class (DEMO)", sha256: toBase64url(sha256(utf8("DEMO evidence 2"))) },
    ],
  };
  const birth: CardDraft = {
    v: 1,
    id: id(3),
    type: "BIRTH_CERTIFICATE",
    trust: "DECLARED",
    holderKey: pub(keys.holder),
    issued: "2026-03-02",
    holder,
    subject: { place: "Port-au-Prince (DEMO)", mother: "Marie DEMO Pierre" },
    demo: true,
  };
  const birthBody: Body = {
    v: 1,
    recordId: id(3),
    witnesses: [
      witnessSign(birth, keys.witness1, { name: "Témoin DEMO Un", relation: "aunt", contact: "+000 DEMO 0001" }),
      witnessSign(birth, keys.witness2, { name: "Témoin DEMO De", relation: "neighbour", contact: "+000 DEMO 0002" }),
    ],
  };
  const revoked: CardDraft = { ...diploma, id: id(4), issued: "2026-07-01", subject: { title: "Attestation (DEMO, revoked)", year: 2026 } };

  const signed: { name: string; signer: keyof typeof keys; rec: SignedRecord; envelope?: Uint8Array; expected: string }[] = [
    { name: "ISSUED diploma", signer: "lyceeA", rec: issueRecord({ card: diploma, key: keys.lyceeA }), expected: "VALID" },
    { name: "RECONSTRUCTED transcript with body", signer: "lyceeA", rec: issueRecord({ card: transcript, body: transcriptBody, key: keys.lyceeA }), expected: "VALID" },
    { name: "DECLARED birth record with 2 witnesses", signer: "holder", rec: issueRecord({ card: birth, body: birthBody, key: keys.holder }), expected: "VALID" },
    { name: "revoked record (new key B)", signer: "lyceeB", rec: issueRecord({ card: revoked, key: keys.lyceeB }), expected: "REVOKED" },
  ];
  const first = signed[0]!.rec;
  const altered = first.envelope.slice();
  altered[2 + 8] = altered[2 + 8]! ^ 1; // first byte of the signature
  signed.push({ name: "ISSUED diploma with one signature bit flipped", signer: "lyceeA", rec: first, envelope: altered, expected: "ALTERED" });

  const records = signed.map(({ name, signer, rec, envelope, expected }) => {
    const env = envelope ?? rec.envelope;
    const got = verify(env, ctx, rec.bodyText).verdict;
    if (got !== expected) throw new Error(`vector ${name}: expected ${expected}, got ${got}`);
    return {
      name,
      signer,
      card: rec.card,
      cardText: rec.cardText,
      signedMessageHex: toHex(domainMessage(CTX.record, utf8(rec.cardText))),
      ...(rec.body ? { body: rec.body, bodyText: rec.bodyText, bodyDigest: rec.card.bodyDigest } : {}),
      envelope: toBase64url(env),
      url: envelopeToUrl(env),
      expectedVerdict: expected,
    };
  });

  const logVectors = (list: LogEntry[]) =>
    list.map((entry) => ({ entry, canonical: canonicalize(entry), hash: headAfter(entry).hash }));

  return {
    about:
      "Dokiman shared test vectors v1. PUBLIC TEST KEYS for DEMO data only; never use them for real records. Generated by packages/core/scripts/gen-vectors.ts; packages/core/test/vectors.test.ts fails if this file drifts from the code.",
    version: 1,
    contexts: CTX,
    keys: Object.entries(keys).map(([name, k]) => ({
      name,
      role: k.role,
      label: k.label,
      seedText: `dokiman test vector key: ${k.label.slice("DEMO ".length)}`,
      seedHex: toHex(k.secretKey),
      publicKey: pub(k),
      keyId: kid(k),
    })),
    canonical: { valid: canonicalValid, invalid: canonicalInvalid, parseInvalid },
    records,
    logs: {
      registry: logVectors(registry),
      registryHead: { ...registryHead, sig: signHead(registryHead, keys.operator) },
      revocations: logVectors(revocations),
      revocationHead: { ...revocationHead, sig: signHead(revocationHead, keys.operator) },
    },
  };
}
