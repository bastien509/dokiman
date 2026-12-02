import type { VerifyResult } from "./verify.js";

/**
 * What the UI may show for a verification result. The UI renders this model and
 * nothing else, so the honesty rules (honesty.md, VER-12..14) live in one tested
 * function. All visible sentences are i18n message keys, never text from the card,
 * except the card's own fields, which the UI renders as plain text.
 */
export interface Presentation {
  verdictKey: string;
  trustKey?: string;
  /** Sentence that must appear next to the trust level. */
  trustNoticeKey?: string;
  /** True only for a VALID record whose trust level is ISSUED or RECONSTRUCTED. */
  institutionConfirmed: boolean;
  /** Registry name of the issuer; only for VALID or REVOKED, never for DECLARED records. */
  issuerName?: string;
  /** Shown as "declared: studied at ...", never as an issuer. */
  declaredInstitution?: string;
  evidenceNote?: string;
  witnessNoticeKey?: string;
  demoBanner: boolean;
  offlineNoticeKey?: string;
  snapshotAt: string;
  reasonKeys: string[];
}

export function describeResult(r: VerifyResult): Presentation {
  const card = r.card;
  const p: Presentation = {
    verdictKey: `verdict.${r.verdict}`,
    institutionConfirmed: r.verdict === "VALID" && (r.trust === "ISSUED" || r.trust === "RECONSTRUCTED"),
    demoBanner: card?.demo === true || r.issuer?.demo === true,
    snapshotAt: r.snapshotAt,
    reasonKeys: r.reasons.map((x) => `reason.${x}`),
  };
  if (r.offline) p.offlineNoticeKey = "verify.offlineSnapshot";
  if (r.trust) p.trustKey = `trust.${r.trust}`;
  if (r.trust === "DECLARED") {
    p.trustNoticeKey = "trust.DECLARED.notice";
    if (card?.declaredInstitution !== undefined) p.declaredInstitution = card.declaredInstitution;
    if (!r.witnessesChecked) p.witnessNoticeKey = "trust.DECLARED.witnessesNotChecked";
  } else if (r.trust) {
    // Only when this issuer's registered key verified the signature.
    if (r.issuer && (r.verdict === "VALID" || r.verdict === "REVOKED")) p.issuerName = r.issuer.name;
    if (r.trust === "RECONSTRUCTED") {
      p.trustNoticeKey = "trust.RECONSTRUCTED.notice";
      if (card?.evidence !== undefined) p.evidenceNote = card.evidence;
    }
  }
  return p;
}
