// DEMO cast for the hackathon (T3.2). Every name, ID and key here is synthetic and marked DEMO.
// Demo issuer keys come from PUBLIC seed strings on purpose, so a judge can try the issuer
// portal in the browser. That means anyone can sign as a DEMO issuer: the registry, every
// record and the UI say DEMO. A real issuer's private key never leaves its own machine.
// Shared by the server (seeding the registry) and the browser (demo issuer portal).
import {
  type Body,
  type CardDraft,
  envelopeToUrl,
  issueRecord,
  keyFromSecret,
  keyIdOf,
  type KeyRole,
  sha256,
  type SignedRecord,
  type SigningKey,
  toBase64url,
  utf8,
  witnessSign,
} from "@dokiman/core";

export function demoKey(name: string, role: KeyRole): SigningKey {
  return keyFromSecret(sha256(utf8(`dokiman demo key: ${name}`)), { role, label: `DEMO ${name}`, demo: true });
}
export const kid = (k: SigningKey) => toBase64url(keyIdOf(k.publicKey));
const demoId = (name: string) => toBase64url(sha256(utf8(`dokiman demo record: ${name}`)).slice(0, 16));
const demoDigest = (name: string) => toBase64url(sha256(utf8(`dokiman demo file: ${name}`)));

export interface DemoIssuer {
  issuerId: string;
  name: string;
  kind: "SCHOOL" | "CIVIL_REGISTRY";
  country: "HT";
  /** Keys in order; a key with `rotatesFrom` replaces an earlier one (KEY_ROTATE). */
  keys: { seed: string; validFrom: string; rotatesFrom?: number }[];
}

export const DEMO_ISSUERS: DemoIssuer[] = [
  {
    issuerId: "lycee-demo-soleil",
    name: "Lycée DEMO Soleil, Port-au-Prince",
    kind: "SCHOOL",
    country: "HT",
    keys: [
      { seed: "lycee-demo-soleil 2015", validFrom: "2015-01-01" },
      { seed: "lycee-demo-soleil 2026", validFrom: "2026-01-01", rotatesFrom: 0 },
    ],
  },
  {
    issuerId: "universite-demo-lumiere",
    name: "Université DEMO Lumière, Port-au-Prince",
    kind: "SCHOOL",
    country: "HT",
    keys: [{ seed: "universite-demo-lumiere 2010", validFrom: "2010-01-01" }],
  },
  {
    issuerId: "etat-civil-demo-jacmel",
    name: "État civil DEMO, Jacmel",
    kind: "CIVIL_REGISTRY",
    country: "HT",
    keys: [{ seed: "etat-civil-demo-jacmel 2000", validFrom: "2000-01-01" }],
  },
];

export const issuerKey = (seed: string) => demoKey(seed, "issuer");
/** The key the demo portal signs with today: the newest key of each demo issuer. */
export const currentIssuerKey = (issuerId: string): SigningKey => {
  const iss = DEMO_ISSUERS.find((i) => i.issuerId === issuerId);
  if (!iss) throw new Error(`unknown demo issuer ${issuerId}`);
  return issuerKey(iss.keys[iss.keys.length - 1]!.seed);
};

export const HOLDER = { name: "Nadège DEMO Joseph", born: "2002-03-14" };

export interface DemoRecord {
  slug: "diploma" | "transcript" | "birth" | "revoked";
  signed: SignedRecord;
  url: string;
}

function rec(slug: DemoRecord["slug"], signed: SignedRecord): DemoRecord {
  return { slug, signed, url: envelopeToUrl(signed.envelope) };
}

/** Nadège's records: one per trust level, plus an older diploma that was revoked. Deterministic. */
export function demoRecords(): DemoRecord[] {
  const lyceeOld = issuerKey("lycee-demo-soleil 2015");
  const lumiere = issuerKey("universite-demo-lumiere 2010");

  const diploma = issueRecord({
    key: lyceeOld,
    card: {
      v: 1,
      id: demoId("nadege diploma"),
      type: "DIPLOMA",
      trust: "ISSUED",
      issuerId: "lycee-demo-soleil",
      issued: "2020-07-15",
      holder: HOLDER,
      subject: { title: "Baccalauréat, série Philo", year: 2020 },
      demo: true,
    },
  });

  const transcriptId = demoId("nadege transcript");
  const transcriptCard: CardDraft = {
    v: 1,
    id: transcriptId,
    type: "TRANSCRIPT",
    trust: "RECONSTRUCTED",
    issuerId: "universite-demo-lumiere",
    issued: "2026-10-02",
    holder: HOLDER,
    subject: { level: "Licence, sciences infirmières", fromYear: 2020, toYear: 2024 },
    evidence: "Rebuilt from 3 report-card photos and a professor's grade sheet after the faculty archive burned",
    demo: true,
  };
  const transcriptBody: Body = {
    v: 1,
    recordId: transcriptId,
    lines: [
      { subject: "Anatomie et physiologie", grade: "15/20", year: 2021 },
      { subject: "Soins infirmiers de base", grade: "16/20", year: 2021 },
      { subject: "Pharmacologie", grade: "13/20", year: 2022 },
      { subject: "Santé communautaire", grade: "17/20", year: 2023 },
      { subject: "Stage hospitalier", grade: "16/20", year: 2024 },
    ],
    evidence: [
      { kind: "REPORT_CARD_PHOTO", description: "Photo of the year 1 report card kept by the student (DEMO)", sha256: demoDigest("report card 1") },
      { kind: "REPORT_CARD_PHOTO", description: "Photo of the year 2 report card (DEMO)", sha256: demoDigest("report card 2") },
      { kind: "REPORT_CARD_PHOTO", description: "Photo of the year 3 report card (DEMO)", sha256: demoDigest("report card 3") },
      { kind: "GRADE_SHEET", description: "Professor's own grade sheet for the 2024 internship (DEMO)", sha256: demoDigest("grade sheet") },
    ],
  };
  const transcript = issueRecord({ key: lumiere, card: transcriptCard, body: transcriptBody });

  const holderKey = demoKey("nadege holder", "holder");
  const birthId = demoId("nadege birth");
  const birthCard: CardDraft = {
    v: 1,
    id: birthId,
    type: "BIRTH_CERTIFICATE",
    trust: "DECLARED",
    declaredInstitution: "État civil DEMO, Jacmel (register out of reach)",
    holderKey: toBase64url(holderKey.publicKey),
    issued: "2026-11-20",
    holder: HOLDER,
    subject: { place: "Jacmel", mother: "Marie DEMO Joseph", father: "Jean DEMO Joseph" },
    demo: true,
  };
  const birthBody: Body = {
    v: 1,
    recordId: birthId,
    witnesses: [
      witnessSign(birthCard, demoKey("witness rose", "witness"), { name: "Rose DEMO Pierre", relation: "Godmother", contact: "DEMO, no real contact" }),
      witnessSign(birthCard, demoKey("witness paul", "witness"), { name: "Paul DEMO Etienne", relation: "Neighbour since 2002", contact: "DEMO, no real contact" }),
    ],
  };
  const birth = issueRecord({ key: holderKey, card: birthCard, body: birthBody });

  const revoked = issueRecord({
    key: lyceeOld,
    card: {
      v: 1,
      id: demoId("nadege diploma misspelled"),
      type: "DIPLOMA",
      trust: "ISSUED",
      issuerId: "lycee-demo-soleil",
      issued: "2020-07-10",
      holder: { name: "Nadej DEMO Joseph", born: "2002-03-14" },
      subject: { title: "Baccalauréat, série Philo", year: 2020 },
      demo: true,
    },
  });

  return [rec("diploma", diploma), rec("transcript", transcript), rec("birth", birth), rec("revoked", revoked)];
}

/** Showcase records the public API refuses to revoke, so the demo story keeps working. */
export const PROTECTED_DEMO_SLUGS: DemoRecord["slug"][] = ["diploma", "transcript", "birth"];
