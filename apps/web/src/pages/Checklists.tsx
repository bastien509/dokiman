import { useState } from "react";
import { type Checklist, checklistSchema, decodeEnvelope, type DocKind, docForRecordType, envelopeFromInput, fromUtf8, matchChecklist } from "@dokiman/core";
import br from "../../../../data/checklists/br.json";
import ca from "../../../../data/checklists/ca.json";
import cl from "../../../../data/checklists/cl.json";
import dom from "../../../../data/checklists/do.json";
import us from "../../../../data/checklists/us.json";
import { Link } from "../components";
import { type Lang, useI18n } from "../i18n";
import type { OpenWallet } from "../lib/wallet";

const LISTS: Checklist[] = [dom, ca, us, cl, br].map((c) => checklistSchema.parse(c));

function walletDocs(w: OpenWallet | null): Set<DocKind> | undefined {
  if (!w) return undefined;
  const have = new Set<DocKind>();
  for (const e of w.entries.values()) {
    if (e.kind === "photo") {
      if (e.doc === "PASSPORT") have.add("PASSPORT");
    } else {
      const type = typeFromUrl(e.url);
      if (type) have.add(docForRecordType(type));
    }
  }
  return have;
}

function typeFromUrl(url: string): "DIPLOMA" | "TRANSCRIPT" | "BIRTH_CERTIFICATE" | undefined {
  const m = /"type":"(DIPLOMA|TRANSCRIPT|BIRTH_CERTIFICATE)"/.exec(decodeCard(url));
  return m?.[1] as "DIPLOMA" | "TRANSCRIPT" | "BIRTH_CERTIFICATE" | undefined;
}
/** Reads the card text to know the document type. Only for matching; verification is separate. */
function decodeCard(url: string): string {
  try {
    return fromUtf8(decodeEnvelope(envelopeFromInput(url.split("#")[1] ?? url)).cardBytes);
  } catch {
    return "";
  }
}

export function Checklists({ wallet }: { wallet: OpenWallet | null }) {
  const { t, lang } = useI18n();
  const [cc, setCc] = useState("DO");
  const list = LISTS.find((c) => c.country === cc)!;
  const have = walletDocs(wallet);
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
              <div className="grid grid-3" style={{ marginTop: 10 }}>
                {have && (
                  <div>
                    <p className="small muted">{t("checklists.have")}</p>
                    <div className="chips">
                      {m.have.map((d) => (
                        <span key={d} className="chip good">
                          {t(`doc.${d}`)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <p className="small muted">{t("checklists.missing")}</p>
                  <div className="chips">
                    {m.missing.map((d) => (
                      <span key={d} className="chip bad">
                        {t(`doc.${d}`)}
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
              <p className="small" style={{ marginTop: 12 }}>
                <a href={p.officialUrl} rel="noreferrer">
                  {t("checklists.official")} ↗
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
