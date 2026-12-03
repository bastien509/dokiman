import { useState } from "react";
import { type Checklist, checklistSchema, type DocKind, docForRecordType, matchChecklist, type TrustLevel, verify } from "@dokiman/core";
import type { TrustState } from "../App";
import br from "../../../../data/checklists/br.json";
import ca from "../../../../data/checklists/ca.json";
import cl from "../../../../data/checklists/cl.json";
import dom from "../../../../data/checklists/do.json";
import us from "../../../../data/checklists/us.json";
import { Link } from "../components";
import { type Lang, useI18n } from "../i18n";
import type { OpenWallet } from "../lib/wallet";

const LISTS: Checklist[] = [dom, ca, us, cl, br].map((c) => checklistSchema.parse(c));

interface WalletDocs {
  /** Documents backed by a record that verifies as VALID now, with its trust level. */
  have: Map<DocKind, TrustLevel | "PHOTO">;
  /** Documents whose only records do not verify as VALID now (altered, revoked, unknown issuer, or no registry). */
  unverified: Set<DocKind>;
}
/**
 * Which documents the wallet holds, decided on this device. A record counts only when it
 * verifies as VALID against the registry right now (honesty.md: a record that does not verify
 * must not look like it covers a requirement). Its trust level is shown with it.
 */
function walletDocs(w: OpenWallet | null, trust: TrustState): WalletDocs | undefined {
  if (!w) return undefined;
  const out: WalletDocs = { have: new Map(), unverified: new Set() };
  const ctx = trust.status === "ready" ? trust.snap.ctx : undefined;
  for (const e of w.entries.values()) {
    if (e.kind === "photo") {
      if (e.doc === "PASSPORT" && !out.have.has("PASSPORT")) out.have.set("PASSPORT", "PHOTO");
      continue;
    }
    const r = ctx ? verify(e.url, ctx, e.body) : undefined;
    const type = r?.card?.type;
    if (!r || !type) continue;
    const doc = docForRecordType(type);
    if (r.verdict === "VALID" && r.trust) out.have.set(doc, r.trust);
    else out.unverified.add(doc);
  }
  for (const d of out.have.keys()) out.unverified.delete(d);
  return out;
}
export function Checklists({ trust, wallet }: { trust: TrustState; wallet: OpenWallet | null }) {
  const { t, lang } = useI18n();
  const [cc, setCc] = useState("DO");
  const list = LISTS.find((c) => c.country === cc)!;
  const docs = walletDocs(wallet, trust);
  const have = docs ? new Set(docs.have.keys()) : undefined;
  const matches = matchChecklist(list, have ?? new Set());
  const L = (o: Record<Lang, string>) => o[lang];

  return (
    <div className="stack">
      <h1>{t("checklists.title")}</h1>
      <p className="lead">{t("checklists.lead")}</p>
      <p className="notice">{t("checklists.notLegal")}</p>
      <div className="actions" role="tablist" aria-label={t("checklists.title")}>
        {LISTS.map((c) => (
          <button key={c.country} type="button" role="tab" aria-selected={c.country === cc} className={c.country === cc ? "" : "ghost"} onClick={() => setCc(c.country)}>
            {L(c.name)}
          </button>
        ))}
      </div>
      {!have && (
        <p className="small">
          <Link to="/wallet">{t("checklists.openWallet")}</Link>
        </p>
      )}
      <div className="record-list">
        {list.processes.map((p) => {
          const m = matches.find((x) => x.processId === p.id)!;
          return (
            <article key={p.id} className="card">
              <h3>{L(p.title)}</h3>
              {p.status === "uncertain" && (
                <p className="chip warn">
                  {t("checklists.uncertain")}
                  {p.statusNote ? `: ${L(p.statusNote)}` : ""}
                </p>
              )}
              {p.status === "current" && p.statusNote && <p className="small muted">{L(p.statusNote)}</p>}
              {p.sourceKind && p.sourceKind !== "government" && <p className="chip">{t(`checklists.source.${p.sourceKind}`)}</p>}
              {p.requires.length === 0 && <p className="small">{t("checklists.noDocs")}</p>}
              <div className="grid grid-3" style={{ marginTop: 10 }}>
                {have && (
                  <div>
                    <p className="small muted">{t("checklists.have")}</p>
                    <div className="chips">
                      {m.have.map((d) => {
                        const level = docs!.have.get(d);
                        return (
                          <span key={d} className="chip good">
                            {t(`doc.${d}`)}
                            {level && level !== "PHOTO" ? ` · ${t(`trust.${level}`)}` : ""}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div>
                  <p className="small muted">{t("checklists.missing")}</p>
                  <div className="chips">
                    {m.missing.map((d) => (
                      <span key={d} className="chip bad">
                        {t(`doc.${d}`)}
                        {docs?.unverified.has(d) ? ` (${t("checklists.haveUnverified")})` : ""}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="small muted">{t("checklists.maybe")}</p>
                  <div className="chips">
                    {m.maybe.map((d) => (
                      <span key={d} className="chip">
                        {t(`doc.${d}`)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              {p.requires.some((r) => r.note) && (
                <ul className="small" lang="en" style={{ marginTop: 10 }}>
                  {p.requires
                    .filter((r) => r.note)
                    .map((r) => (
                      <li key={r.doc}>
                        {t(`doc.${r.doc}`)}: {r.note}
                      </li>
                    ))}
                </ul>
              )}
              <p className="small" style={{ marginTop: 12 }}>
                <a href={p.officialUrl} rel="noreferrer">
                  {t(p.sourceKind && p.sourceKind !== "government" ? "checklists.sourcePage" : "checklists.official")} ↗
                </a>{" "}
                · <span className="muted">{t("checklists.checked", { date: list.lastChecked })}</span>
              </p>
            </article>
          );
        })}
      </div>
    </div>
  );
}
