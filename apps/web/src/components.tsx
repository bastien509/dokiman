import QRCode from "qrcode";
import { type MouseEvent, type ReactNode, useEffect, useState } from "react";
import { type Card, describeResult, type TrustLevel, verify, type VerifyResult } from "@dokiman/core";
import { useI18n } from "./i18n";
import { useRouter } from "./router";
import type { TrustSnapshot } from "./lib/trust";

export function Link({ to, children, className, current }: { to: string; children: ReactNode; className?: string; current?: boolean }) {
  const { go } = useRouter();
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    go(to);
  };
  return (
    <a href={to} onClick={onClick} className={className} aria-current={current ? "page" : undefined}>
      {children}
    </a>
  );
}

export function BrandMark() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="20" cy="20" r="13" fill="none" stroke="var(--seal)" strokeWidth="1.4" strokeDasharray="2 2.2" />
      <path d="M14 12h7.5a7.5 8 0 0 1 0 16H14z" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
    </svg>
  );
}

export function Stamp({ trust, small, muted }: { trust: TrustLevel; small?: boolean; muted?: boolean }) {
  const { t } = useI18n();
  const label = t(`trust.${trust}`);
  return (
    <div
      className={`stamp ${trust === "DECLARED" ? "declared" : ""} ${small ? "small" : ""} ${label.length > 9 ? "long" : ""} ${muted ? "void" : ""}`}
      role="img"
      aria-label={label}
    >
      {label}
    </div>
  );
}

export function Qr({ text, label }: { text: string; label: string }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(text, { errorCorrectionLevel: "M", margin: 1, width: 440, color: { dark: "#1b2a44", light: "#fffdf8" } })
      .then((u) => live && setSrc(u))
      .catch(() => live && setSrc(undefined));
    return () => {
      live = false;
    };
  }, [text]);
  return <div className="qr">{src ? <img src={src} alt={label} /> : <span className="muted small">…</span>}</div>;
}

function VerdictIcon({ verdict }: { verdict: VerifyResult["verdict"] }) {
  const ok = verdict === "VALID";
  const warn = verdict === "UNKNOWN_ISSUER" || verdict === "UNREADABLE";
  return (
    <svg className="icon" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeWidth="2.5" />
      {ok ? (
        <path d="M12 21l5.5 5.5L29 14" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      ) : warn ? (
        <path d="M20 11v12M20 28.5v.5" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
      ) : (
        <path d="M13 13l14 14M27 13L13 27" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
      )}
    </svg>
  );
}

function subjectRows(card: Card, t: (k: string) => string): [string, string][] {
  switch (card.type) {
    case "DIPLOMA":
      return [[t("subject.title"), card.subject.title], [t("subject.year"), String(card.subject.year)]];
    case "TRANSCRIPT":
      return [[t("subject.level"), card.subject.level], [t("subject.years"), `${card.subject.fromYear}–${card.subject.toYear}`]];
    case "BIRTH_CERTIFICATE":
      return [
        [t("subject.place"), card.subject.place],
        ...(card.subject.mother ? ([[t("subject.mother"), card.subject.mother]] as [string, string][]) : []),
        ...(card.subject.father ? ([[t("subject.father"), card.subject.father]] as [string, string][]) : []),
      ];
  }
}

interface BodyView {
  lines?: { subject: string; grade: string; year?: number }[];
  evidence?: { kind: string; description: string }[];
  witnesses?: { name: string; relation: string }[];
}

/** Renders a verification result. Every sentence comes from describeResult()'s message keys;
 *  card fields are rendered as plain text, never as HTML. */
export function ResultView({ result, body }: { result: VerifyResult; body?: unknown }) {
  const { t } = useI18n();
  const p = describeResult(result);
  const card = result.card;
  // Only a record whose signature holds (VALID, or REVOKED by its real issuer) may show its
  // trust notices and evidence. Anything else shows what the record *claims*, nothing more.
  const trusted = result.verdict === "VALID" || result.verdict === "REVOKED";
  const b = (result.bodyChecked && trusted ? body : undefined) as BodyView | undefined;
  return (
    <div className="stack" aria-live="polite">
      <div className={`verdict v-${result.verdict}`}>
        <VerdictIcon verdict={result.verdict} />
        <div>
          <h2>{t(p.verdictKey)}</h2>
          <p>{t(`${p.verdictKey}.sub`)}</p>
        </div>
      </div>
      {result.verdict === "VALID" && <p className="small">{t("verify.validMeaning")}</p>}
      {p.demoBanner && <p className="chip warn">DEMO</p>}
      {card && (
        <div className="card stamp-in">
          <div className="record">
            <div>
              {!trusted && <p className="chip bad">{t("verify.claims")}</p>}
              <p className="muted small">{t(`type.${card.type}`)}</p>
              <h3>{card.holder.name}</h3>
              <dl>
                <dt>{t("verify.born")}</dt>
                <dd>{card.holder.born}</dd>
                {subjectRows(card, t).map(([k, v]) => (
                  <FragmentRow key={k} k={k} v={v} />
                ))}
                {p.issuerName && (
                  <>
                    <dt>{t("verify.issuer")}</dt>
                    <dd>{p.issuerName}</dd>
                  </>
                )}
                {p.declaredInstitution && (
                  <>
                    <dt>{t("verify.declaredAt")}</dt>
                    <dd>{p.declaredInstitution}</dd>
                  </>
                )}
                <dt>{t("verify.issued")}</dt>
                <dd>{card.issued}</dd>
                <dt>{t("verify.recordId")}</dt>
                <dd className="mono">{card.id}</dd>
              </dl>
            </div>
            {p.trustKey && card.trust && <Stamp trust={card.trust} muted={!trusted} />}
          </div>
          {result.verdict === "VALID" && (
            <p className={p.institutionConfirmed ? "chip good" : "chip warn"}>{t(p.institutionConfirmed ? "verify.confirmed" : "verify.notConfirmed")}</p>
          )}
          {trusted && p.trustNoticeKey && <p className="notice">{t(p.trustNoticeKey)}</p>}
          {trusted && p.evidenceNote && (
            <p className="notice calm">
              <strong>{t("verify.evidence")}:</strong> {p.evidenceNote}
            </p>
          )}
          {trusted && p.witnessNoticeKey && <p className="notice calm">{t(p.witnessNoticeKey)}</p>}
          {b?.lines && (
            <>
              <h3>{t("verify.lines")}</h3>
              <table className="lines">
                <tbody>
                  {b.lines.map((l, i) => (
                    <tr key={i}>
                      <td>{l.subject}</td>
                      <td>{l.year ?? ""}</td>
                      <td>{l.grade}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {b?.evidence && (
            <ul className="small">
              {b.evidence.map((e, i) => (
                <li key={i}>{e.description}</li>
              ))}
            </ul>
          )}
          {b?.witnesses && (
            <p className="small">
              <strong>{t("verify.witnesses")}:</strong> {b.witnesses.map((w) => `${w.name} (${w.relation})`).join(" · ")}
            </p>
          )}
          {trusted && <p className="small muted">{t(result.bodyChecked ? "verify.bodyChecked" : "verify.bodyNotChecked")}</p>}
        </div>
      )}
      {p.reasonKeys.length > 0 && result.verdict !== "VALID" && (
        <ul className="small">
          {p.reasonKeys.map((k) => (
            <li key={k}>{t(k)}</li>
          ))}
        </ul>
      )}
      <p className="small muted">
        {p.offlineNoticeKey
          ? t(p.offlineNoticeKey, { time: new Date(p.snapshotAt).toLocaleString() })
          : `${t("verify.online")} ${t("verify.snapshot", { time: new Date(p.snapshotAt).toLocaleString() })}`}
      </p>
    </div>
  );
}

function FragmentRow({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  );
}

/** verify() is total: it never throws, whatever the input (property 7). */
export function check(trust: TrustSnapshot, input: string, body?: unknown): VerifyResult {
  return verify(input, trust.ctx, body ?? undefined);
}
