// Generates the judges' test kit in docs/demo-test/: one record per verdict, as a link, a
// .dokiman.json file and a QR code (SVG), and checks each expected result against the LIVE
// registry (operator key pinned) before writing anything. Run from the repo root:
//   npx tsx scripts/gen-demo-test.ts
// Everything is DEMO data. The "unregistered" key is a public test seed and is never in the registry.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { describeResult, envelopeToUrl, issueRecord, keyFromSecret, sha256, toBase64url, utf8, verify } from "@dokiman/core";
import { demoRecords } from "../apps/web/src/lib/demo";
import { recordFileText, tamperLink } from "../apps/web/src/lib/records";
import { loadTrust } from "../packages/mcp-registry/src/trust";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(repo, "docs/demo-test");
mkdirSync(resolve(out, "records"), { recursive: true });
mkdirSync(resolve(out, "qr"), { recursive: true });

interface Case {
  slug: string;
  title: string;
  url: string;
  body?: unknown;
  /** Shown to judges. */
  expect: string;
  /** Checked exactly against the live registry: verdict, trust level, body checked, witnesses checked. */
  want: [string, string | undefined, boolean, boolean];
  howTo: string;
}
const demos = Object.fromEntries(demoRecords().map((x) => [x.slug, x]));
const d = (slug: string) => demos[slug]!;

// A key that is NOT in the registry: a correct signature must still not read as Valid.
const stranger = keyFromSecret(sha256(utf8("dokiman demo-test: unregistered DEMO key")), { role: "issuer", label: "DEMO unregistered test key", demo: true });
const strangerRecord = issueRecord({
  key: stranger,
  card: {
    v: 1,
    id: toBase64url(sha256(utf8("dokiman demo-test: unknown issuer record")).slice(0, 16)),
    type: "DIPLOMA",
    trust: "ISSUED",
    issuerId: "lycee-demo-soleil",
    issued: "2026-11-01",
    holder: { name: "Test DEMO Inconnu", born: "2001-01-01" },
    subject: { title: "Diplôme forgé (DEMO)", year: 2026 },
    demo: true,
  },
});

// The transcript with one grade changed in its body (the signed card is untouched).
const transcript = d("transcript");
const changedBody = structuredClone(transcript.signed.body) as { lines: { subject: string; grade: string }[] };
const line = changedBody.lines.find((l) => l.subject === "Pharmacologie")!;
const oldGrade = line.grade;
line.grade = "19/20";

const tampered = tamperLink(d("diploma").url)!;

const cases: Case[] = [
  { slug: "01-issued-diploma", title: "Diploma, ISSUED", url: d("diploma").url, expect: "VALID · ISSUED", want: ["VALID", "ISSUED", false, false], howTo: "scan or open the link" },
  { slug: "02-reconstructed-transcript", title: "Transcript, RECONSTRUCTED, with grades and evidence", url: transcript.url, body: transcript.signed.body, expect: "VALID · RECONSTRUCTED · grades and evidence checked", want: ["VALID", "RECONSTRUCTED", true, false], howTo: "open the file" },
  { slug: "03-declared-birth", title: "Birth record, DECLARED with 2 witnesses", url: d("birth").url, body: d("birth").signed.body, expect: "VALID · DECLARED · witnesses checked", want: ["VALID", "DECLARED", true, true], howTo: "open the file" },
  { slug: "04-revoked-diploma", title: "Old diploma, revoked by the school", url: d("revoked").url, expect: "REVOKED", want: ["REVOKED", "ISSUED", false, false], howTo: "scan or open the link" },
  { slug: "05-altered-link", title: `Diploma link with one character changed (issue year ${tampered.from.slice(-4)} → ${tampered.to.slice(-4)})`, url: tampered.url, expect: "ALTERED", want: ["ALTERED", "ISSUED", false, false], howTo: "scan or open the link" },
  { slug: "06-altered-grade", title: `Transcript file with one grade changed (Pharmacologie ${oldGrade} → 19/20)`, url: transcript.url, body: changedBody, expect: "ALTERED", want: ["ALTERED", "RECONSTRUCTED", false, false], howTo: "open the file" },
  { slug: "07-unknown-issuer", title: "Diploma signed by a key the registry does not list", url: envelopeToUrl(strangerRecord.envelope), expect: "UNKNOWN_ISSUER", want: ["UNKNOWN_ISSUER", "ISSUED", false, false], howTo: "scan or open the link" },
  { slug: "08-unreadable", title: "Not a Dokiman record", url: "https://dokiman.amah.ai/v#this-is-not-a-dokiman-record", expect: "UNREADABLE", want: ["UNREADABLE", undefined, false, false], howTo: "open the link" },
];

const trust = await loadTrust({ base: "https://dokiman.amah.ai" });
if (!trust.operatorPinned) throw new Error("operator key not pinned: put the operator public key in .secrets/operator.pub or DOKIMAN_OPERATOR_PUB");
const rows: string[] = [];
for (const c of cases) {
  const r = verify(c.url, trust.ctx, c.body);
  const got = JSON.stringify([r.verdict, r.trust, r.bodyChecked, r.witnessesChecked]);
  if (got !== JSON.stringify(c.want)) throw new Error(`${c.slug}: expected ${JSON.stringify(c.want)}, the live registry gave ${got} (${r.reasons.join(",")})`);
  const p = describeResult(r);
  writeFileSync(resolve(out, "records", `${c.slug}.dokiman.json`), recordFileText(c.url, c.body) + "\n");
  writeFileSync(resolve(out, "qr", `${c.slug}.svg`), await QRCode.toString(c.url, { type: "svg", errorCorrectionLevel: "M", margin: 4, color: { dark: "#1B2A44", light: "#FFFFFF" } }));
  const reasons = r.reasons.length ? r.reasons.map((x) => `\`${x}\``).join(", ") : "none";
  rows.push(`| ${c.title} | **${c.expect}** | ${reasons}${p.institutionConfirmed ? "" : " · not shown as institution-confirmed"} | [link](${c.url}) | [file](records/${c.slug}.dokiman.json) | [QR](qr/${c.slug}.svg) | ${c.howTo} |`);
}

const md = `# Dokiman test kit (DEMO)
Generated by [\`scripts/gen-demo-test.ts\`](../../scripts/gen-demo-test.ts) at ${trust.fetchedAt}. Before writing these files, the script checked every expected result against the live registry at ${trust.source} (operator key pinned, registry seq ${trust.registryHead.seq}, revocation seq ${trust.revocationHead.seq}). Every record is synthetic and marked DEMO. The step-by-step guide is [docs/DEMO-TEST.md](../DEMO-TEST.md).

How to use each record: the **link** opens the verifier directly. The **file** goes in Verify → "Open a record file" (or Wallet → "Add a record file") and carries the grades, evidence or witnesses. The **QR** can be scanned from this screen with a phone camera.

| Record | Expected | Reasons shown | Link | File | QR | How |
|---|---|---|---|---|---|---|
${rows.join("\n")}

Notes:
- 02 and 03 also verify from the link or QR alone, but then the page says the grades, evidence or witnesses were not checked. Open the file to check them.
- 06 uses the same signed link as 02. Only one grade in the file changed, and the body digest inside the signature no longer matches.
- 07 is signed correctly, but by a key the registry does not list for Lycée DEMO Soleil, so it is Unknown issuer, never Valid.
- Results can change if the live registry changes (for example if someone revokes a record with the public DEMO keys). Re-run the script to regenerate the kit.
`;
writeFileSync(resolve(out, "README.md"), md);
console.log(`wrote ${cases.length} cases to docs/demo-test (registry seq ${trust.registryHead.seq}, revocations ${trust.revocationHead.seq})`);
for (const c of cases) console.log(`${c.slug}: ${verify(c.url, trust.ctx, c.body).verdict} (expected ${c.want[0]})`);
