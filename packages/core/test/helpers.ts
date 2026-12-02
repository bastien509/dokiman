import fc from "fast-check";
import {
  type CardDraft,
  checkCanonicalString,
  emptyHead,
  type Head,
  headAfter,
  issuerSign,
  keyFromSecret,
  keyIdOf,
  type KeyRole,
  type LogEntry,
  makeEntry,
  type RegistryState,
  registryView,
  replayRegistry,
  replayRevocations,
  type RevocationState,
  revocationView,
  sha256,
  type SigningKey,
  toBase64url,
  utf8,
  type VerifyContext,
} from "../src/index.js";

/** Runs per property: 1,000 in `npm test`; FC_RUNS may lower it for on-save hooks only. */
export const RUNS = Math.min(1000, Number(process.env.FC_RUNS ?? 1000));
export const runs = (n = RUNS) => ({ numRuns: Math.min(n, RUNS) });

export const cryptoRandom = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** Deterministic DEMO key from a public seed string (test keys are public on purpose). */
export function demoKey(name: string, role: KeyRole): SigningKey {
  return keyFromSecret(sha256(utf8(`dokiman test key: ${name}`)), { role, label: `DEMO ${name}`, demo: true });
}

export const kid = (k: SigningKey) => toBase64url(keyIdOf(k.publicKey));
export const pub = (k: SigningKey) => toBase64url(k.publicKey);

// ---------- text and value arbitraries ----------

const CHARS = [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -'.,/\"\\"]
  .concat([..."òèéàçêôÒÈÉÀÇ"], ["€", "ñ", "ü", "😀", "中", "ǅ"]);

const canonicalString = (s: string) => {
  try {
    checkCanonicalString(s);
    return true;
  } catch {
    return false;
  }
};

/** Valid record text: 1..max code points, NFC, trimmed, no control characters. */
export const textArb = (max: number) =>
  fc
    .oneof(
      fc.array(fc.constantFrom(...CHARS), { minLength: 1, maxLength: max }).map((a) => a.join("")),
      fc.string({ unit: "grapheme", minLength: 1, maxLength: max }),
    )
    .map((s) => s.normalize("NFC").trim())
    .filter((s) => s.length > 0 && [...s].length <= max && canonicalString(s));

export const dateArb = (from = "1950-01-01", to = "2030-12-31") =>
  fc
    .date({ min: new Date(`${from}T00:00:00Z`), max: new Date(`${to}T00:00:00Z`), noInvalidDate: true })
    .map((d) => d.toISOString().slice(0, 10));

export const bytesArb = (n: number) => fc.uint8Array({ minLength: n, maxLength: n });
export const idArb = bytesArb(16).map(toBase64url);
export const yearArb = fc.integer({ min: 1950, max: 2030 });

const subjectArb = {
  DIPLOMA: fc.record({ title: textArb(120), year: yearArb }),
  TRANSCRIPT: fc
    .tuple(textArb(80), yearArb, yearArb)
    .map(([level, a, b]) => ({ level, fromYear: Math.min(a, b), toYear: Math.max(a, b) })),
  BIRTH_CERTIFICATE: fc.record(
    { place: textArb(80), mother: textArb(80), father: textArb(80) },
    { requiredKeys: ["place"] },
  ),
};

export const typeArb = fc.constantFrom("DIPLOMA", "TRANSCRIPT", "BIRTH_CERTIFICATE") as fc.Arbitrary<
  CardDraft["type"]
>;

/** A card draft for an issuer (ISSUED or RECONSTRUCTED). */
export function issuerCardArb(issuerId: string, opts: { trust?: "ISSUED" | "RECONSTRUCTED"; issued?: fc.Arbitrary<string> } = {}) {
  return fc
    .record({
      type: typeArb,
      trust: opts.trust ? fc.constant(opts.trust) : fc.constantFrom("ISSUED", "RECONSTRUCTED"),
      id: idArb,
      issued: opts.issued ?? dateArb("2001-01-01", "2026-05-31"),
      name: textArb(80),
      born: dateArb("1950-01-01", "2010-12-31"),
      evidence: textArb(140),
    })
    .chain((r) =>
      subjectArb[r.type].map(
        (subject) =>
          ({
            v: 1,
            id: r.id,
            type: r.type,
            trust: r.trust,
            issuerId,
            issued: r.issued,
            holder: { name: r.name, born: r.born },
            subject,
            demo: true,
            ...(r.trust === "RECONSTRUCTED" ? { evidence: r.evidence } : {}),
          }) as CardDraft,
      ),
    );
}

export const evidenceListArb = fc.array(
  fc.record({
    kind: fc.constantFrom("REPORT_CARD_PHOTO", "GRADE_SHEET", "TEACHER_STATEMENT", "REGISTER_PAGE", "OTHER"),
    description: textArb(140),
    sha256: bytesArb(32).map(toBase64url),
  }),
  { minLength: 1, maxLength: 4 },
);

export const linesArb = fc.array(fc.record({ subject: textArb(80), grade: textArb(16) }), { maxLength: 8 });

// ---------- a DEMO world: operator, issuers, keys, registry and revocation logs ----------

export interface World {
  operator: SigningKey;
  /** Lycée DEMO Soleil: key A (2000-01-01, rotated to B on 2026-06-01). */
  lycee: { id: string; keyA: SigningKey; keyB: SigningKey };
  /** Registre DEMO Nord: key C, revoked as COMPROMISED. */
  registre: { id: string; keyC: SigningKey; keyD: SigningKey };
  registryEntries: LogEntry[];
  registryHead: Head;
  registry: RegistryState;
  revocationEntries: LogEntry[];
  revocationHead: Head;
  revocations: RevocationState;
}

export const T0 = "2026-01-10T12:00:00Z";

export function buildRegistry(operator: SigningKey, w: Pick<World, "lycee" | "registre">) {
  const entries: LogEntry[] = [];
  let head = emptyHead("registry");
  const add = (op: string, data: Record<string, unknown>, at: string, issuerSig?: string) => {
    const e = makeEntry(head, { op, data: data as never, at, ...(issuerSig ? { issuerSig } : {}) }, operator);
    entries.push(e);
    head = headAfter(e);
  };
  const { lycee, registre } = w;
  add("ISSUER_ADD", { issuerId: lycee.id, name: "Lycée DEMO Soleil", kind: "SCHOOL", country: "HT", demo: true }, T0);
  add("KEY_ADD", { issuerId: lycee.id, keyId: kid(lycee.keyA), publicKey: pub(lycee.keyA), validFrom: "2000-01-01", label: lycee.keyA.label }, T0);
  add("ISSUER_ADD", { issuerId: registre.id, name: "Registre DEMO Nord", kind: "CIVIL_REGISTRY", country: "HT", demo: true }, T0);
  add("KEY_ADD", { issuerId: registre.id, keyId: kid(registre.keyC), publicKey: pub(registre.keyC), validFrom: "2000-01-01", label: registre.keyC.label }, T0);
  const rotate = { issuerId: lycee.id, oldKeyId: kid(lycee.keyA), newKeyId: kid(lycee.keyB), publicKey: pub(lycee.keyB), validFrom: "2026-06-01", label: lycee.keyB.label };
  add("KEY_ROTATE", rotate, "2026-06-01T09:00:00Z", issuerSign("registry", "KEY_ROTATE", rotate, lycee.keyA));
  add("KEY_REVOKE", { issuerId: registre.id, keyId: kid(registre.keyC), reason: "COMPROMISED", effective: "2026-07-01" }, "2026-07-01T09:00:00Z");
  add("KEY_ADD", { issuerId: registre.id, keyId: kid(registre.keyD), publicKey: pub(registre.keyD), validFrom: "2026-07-01", label: registre.keyD.label }, "2026-07-01T09:05:00Z");
  return { entries, head };
}

export function buildWorld(): World {
  const operator = demoKey("operator", "operator");
  const lycee = { id: "lycee-demo-soleil", keyA: demoKey("lycee A", "issuer"), keyB: demoKey("lycee B", "issuer") };
  const registre = { id: "registre-demo-nord", keyC: demoKey("registre C", "issuer"), keyD: demoKey("registre D", "issuer") };
  const { entries, head } = buildRegistry(operator, { lycee, registre });
  const r = replayRegistry(entries, operator.publicKey);
  if (!r.ok) throw new Error(`world registry invalid: ${r.failure} ${r.detail}`);
  const rv = replayRevocations([], operator.publicKey, r.state);
  if (!rv.ok) throw new Error("world revocations invalid");
  return {
    operator,
    lycee,
    registre,
    registryEntries: entries,
    registryHead: head,
    registry: r.state,
    revocationEntries: [],
    revocationHead: rv.head,
    revocations: rv.state,
  };
}

export function revoke(world: World, issuerId: string, key: SigningKey, recordId: string, at = "2026-08-01T10:00:00Z") {
  const data = { issuerId, recordId, keyId: kid(key), reason: "SUPERSEDED" as const };
  const e = makeEntry(world.revocationHead, { op: "RECORD_REVOKE", data, at, issuerSig: issuerSign("revocations", "RECORD_REVOKE", data, key) }, world.operator);
  const r = replayRevocations([e], world.operator.publicKey, world.registry, { head: world.revocationHead, state: world.revocations });
  if (!r.ok) throw new Error(`revoke failed: ${r.failure} ${r.detail}`);
  return { ...world, revocationEntries: [...world.revocationEntries, e], revocationHead: r.head, revocations: r.state };
}

export function ctxOf(world: World, offline = false): VerifyContext {
  return {
    registry: registryView(world.registry),
    revocations: revocationView(world.revocations),
    offline,
    snapshotAt: world.registryHead.at,
  };
}
