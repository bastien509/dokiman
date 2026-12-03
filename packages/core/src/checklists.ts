import { z } from "zod";
import type { RecordType } from "./record.js";

/**
 * Country checklists (CHK-1..6). Data lives in data/checklists/<cc>.json, one file per
 * country, written from docs/research.md. Pure: the caller loads the JSON. Official links
 * only: every URL's host must be in the file's allowlist (CHK-2). Never legal advice.
 */
export const DOC_KINDS = [
  "DIPLOMA",
  "TRANSCRIPT",
  "BIRTH_CERTIFICATE",
  "PASSPORT",
  "STUDENT_VISA",
  "ADMISSION_LETTER",
  "HEALTH_INSURANCE",
  "PROOF_OF_FUNDS",
  "POLICE_RECORD",
  "TRANSLATION",
  "ATTESTATION_LETTER",
  "MEDICAL_EXAM",
] as const;
export type DocKind = (typeof DOC_KINDS)[number];

const langText = z.strictObject({ en: z.string().min(1), ht: z.string().min(1), fr: z.string().min(1), es: z.string().min(1) });
export type LangText = z.infer<typeof langText>;

export const checklistSchema = z.strictObject({
  country: z.string().regex(/^[A-Z]{2}$/),
  name: langText,
  lastChecked: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  allowedHosts: z.array(z.string().regex(/^[a-z0-9.-]+$/)).min(1),
  processes: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[a-z]{2}-[a-z0-9-]+$/),
        title: langText,
        officialUrl: z.string().url(),
        researchRef: z.string().regex(/^R\d+\.[A-Z]{2}\.\d+$/),
        status: z.enum(["current", "uncertain"]),
        /** Who publishes the linked page. "government" is the default; others are labelled as such. */
        sourceKind: z.enum(["government", "university", "un-agency"]).optional(),
        statusNote: langText.optional(),
        requires: z
          .array(z.strictObject({ doc: z.enum(DOC_KINDS), when: z.enum(["always", "depends"]), note: z.string().optional() }))
          // Empty when the source does not list the documents: the page links to the source only.
          .max(20),
      }),
    )
    .min(1),
});
export type Checklist = z.infer<typeof checklistSchema>;

/** A host is allowed when it equals an allowlisted host or is a subdomain of one. */
export function hostAllowed(url: string, allowedHosts: readonly string[]): boolean {
  let host: string;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    host = u.hostname.toLowerCase();
  } catch {
    return false;
  }
  return allowedHosts.some((h) => host === h || host.endsWith(`.${h}`));
}

/**
 * Problems with a checklist file; empty means it may be shown. A process may list no documents
 * when its source does not name them (the page then links to the source only), and a page not
 * published by a government must say who publishes it (`sourceKind`), honesty.md.
 */
export function checklistProblems(raw: unknown): string[] {
  const parsed = checklistSchema.safeParse(raw);
  if (!parsed.success) return parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  const c = parsed.data;
  const p: string[] = [];
  const ids = new Set<string>();
  for (const proc of c.processes) {
    if (ids.has(proc.id)) p.push(`duplicate process id ${proc.id}`);
    ids.add(proc.id);
    if (!proc.id.startsWith(c.country.toLowerCase() + "-")) p.push(`${proc.id}: id must start with ${c.country.toLowerCase()}-`);
    if (!hostAllowed(proc.officialUrl, c.allowedHosts)) p.push(`${proc.id}: ${proc.officialUrl} is not on the allowlist`);
    if (proc.status === "uncertain" && !proc.statusNote) p.push(`${proc.id}: uncertain status needs a note`);
  }
  return p;
}

/** Record types a wallet record can satisfy. Photos the holder labels count too. */
const RECORD_TO_DOC: Record<RecordType, DocKind> = {
  DIPLOMA: "DIPLOMA",
  TRANSCRIPT: "TRANSCRIPT",
  BIRTH_CERTIFICATE: "BIRTH_CERTIFICATE",
};
export const docForRecordType = (t: RecordType): DocKind => RECORD_TO_DOC[t];

export interface ChecklistMatch {
  processId: string;
  have: DocKind[];
  missing: DocKind[];
  /** Documents needed only in some cases, not yet in the wallet. */
  maybe: DocKind[];
}

/** CHK-4: which required documents the holder already has. Runs on the device only. */
export function matchChecklist(c: Checklist, have: ReadonlySet<DocKind>): ChecklistMatch[] {
  return c.processes.map((proc) => {
    const m: ChecklistMatch = { processId: proc.id, have: [], missing: [], maybe: [] };
    for (const r of proc.requires) {
      if (have.has(r.doc)) m.have.push(r.doc);
      else if (r.when === "always") m.missing.push(r.doc);
      else m.maybe.push(r.doc);
    }
    return m;
  });
}
