import { useState } from "react";
import { type Body, type CardDraft, envelopeToUrl, isCoreError, issueRecord, issuerSign, sha256, toBase64url, utf8 } from "@dokiman/core";
import type { TrustState } from "../App";
import { check, Qr, ResultView } from "../components";
import { useI18n } from "../i18n";
import { payloadOf, stashBody } from "../lib/demo-client";
import { currentIssuerKey, DEMO_ISSUERS, kid } from "../lib/demo";
import { download, recordFileText } from "../lib/records";
import { useRouter } from "../router";

type Kind = "DIPLOMA" | "TRANSCRIPT" | "BIRTH_CERTIFICATE";
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function Issuer({ trust, onChanged }: { trust: TrustState; onChanged: () => void }) {
  const { t } = useI18n();
  const { go } = useRouter();
  const [issuerId, setIssuerId] = useState(DEMO_ISSUERS[0]!.issuerId);
  const issuer = DEMO_ISSUERS.find((i) => i.issuerId === issuerId)!;
  const kinds: Kind[] = issuer.kind === "CIVIL_REGISTRY" ? ["BIRTH_CERTIFICATE"] : ["DIPLOMA", "TRANSCRIPT"];
  const [type, setType] = useState<Kind>("DIPLOMA");
  const kind = kinds.includes(type) ? type : kinds[0]!;
  const [lvl, setLvl] = useState<"ISSUED" | "RECONSTRUCTED">("ISSUED");
  const [f, setF] = useState({
    name: "Jean DEMO Baptiste",
    born: "2003-05-02",
    title: "Baccalauréat, série Sciences",
    year: "2021",
    level: "Licence, génie civil",
    fromYear: "2021",
    toYear: "2024",
    place: "Port-au-Prince",
    mother: "Anne DEMO Baptiste",
    father: "",
    evidence: "Rebuilt from the student's report-card photos and the teacher's own grade book",
  });
  const [out, setOut] = useState<{ url: string; body?: Body; keyLabel: string; recordId: string }>();
  const [err, setErr] = useState<string>();
  const [revState, setRevState] = useState<"idle" | "busy" | "done">("idle");

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const sign = () => {
    setErr(undefined);
    setRevState("idle");
    if (!f.name.includes("DEMO")) return setErr(t("issuer.demoOnly"));
    try {
      const key = currentIssuerKey(issuerId);
      const id = toBase64url(crypto.getRandomValues(new Uint8Array(16)));
      const subject =
        kind === "DIPLOMA"
          ? { title: f.title.trim(), year: Number(f.year) }
          : kind === "TRANSCRIPT"
            ? { level: f.level.trim(), fromYear: Number(f.fromYear), toYear: Number(f.toYear) }
            : { place: f.place.trim(), ...(f.mother.trim() ? { mother: f.mother.trim() } : {}), ...(f.father.trim() ? { father: f.father.trim() } : {}) };
      const card = {
        v: 1,
        id,
        type: kind,
        trust: lvl,
        issuerId,
        issued: today(),
        holder: { name: f.name.trim(), born: f.born },
        subject,
        demo: true,
        ...(lvl === "RECONSTRUCTED" ? { evidence: f.evidence.trim() } : {}),
      } as CardDraft;
      // A real desk hashes each scanned evidence file; this demo hashes the description itself.
      const body: Body | undefined =
        lvl === "RECONSTRUCTED"
          ? { v: 1, recordId: id, evidence: [{ kind: "OTHER", description: f.evidence.trim().slice(0, 140), sha256: toBase64url(sha256(utf8(f.evidence.trim()))) }] }
          : undefined;
      const signed = issueRecord({ card, key, ...(body ? { body } : {}) });
      setOut({ url: envelopeToUrl(signed.envelope), ...(signed.body ? { body: signed.body } : {}), keyLabel: key.label, recordId: id });
    } catch (e) {
      setOut(undefined);
      setErr(t("issuer.error", { msg: isCoreError(e) ? e.message : t("common.error") }));
    }
  };

  const revoke = async () => {
    if (!out) return;
    setRevState("busy");
    const key = currentIssuerKey(issuerId);
    const data = { issuerId, recordId: out.recordId, keyId: kid(key), reason: "ERROR" };
    const r = await fetch("/api/log/revocations/entries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ data, issuerSig: issuerSign("revocations", "RECORD_REVOKE", data, key) }),
    }).catch(() => undefined);
    if (r?.ok) {
      setRevState("done");
      onChanged();
    } else {
      setRevState("idle");
      setErr(t("issuer.revokeError", { msg: r ? `HTTP ${r.status}` : "offline" }));
    }
  };

  const result = out && trust.status === "ready" ? check(trust.snap, out.url, out.body) : undefined;

  return (
    <div className="split">
      <section className="stack">
        <h1>{t("issuer.title")}</h1>
        <p className="lead">{t("issuer.lead")}</p>
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault();
            sign();
          }}
        >
          <div className="field">
            <label htmlFor="iss">{t("issuer.as")}</label>
            <select id="iss" value={issuerId} onChange={(e) => setIssuerId(e.target.value)}>
              {DEMO_ISSUERS.map((i) => (
                <option key={i.issuerId} value={i.issuerId}>
                  {i.name}
                </option>
              ))}
            </select>
          </div>
          <div className="row">
            <div className="field">
              <label htmlFor="type">{t("issuer.type")}</label>
              <select id="type" value={kind} onChange={(e) => setType(e.target.value as Kind)}>
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {t(`type.${k}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="lvl">{t("issuer.trust")}</label>
              <select id="lvl" value={lvl} onChange={(e) => setLvl(e.target.value as "ISSUED" | "RECONSTRUCTED")}>
                <option value="ISSUED">{t("trust.ISSUED")}</option>
                <option value="RECONSTRUCTED">{t("trust.RECONSTRUCTED")}</option>
              </select>
            </div>
          </div>
          <div className="row">
            <div className="field">
              <label htmlFor="name">{t("issuer.holderName")}</label>
              <input id="name" value={f.name} onChange={set("name")} maxLength={80} />
            </div>
            <div className="field">
              <label htmlFor="born">{t("issuer.born")}</label>
              <input id="born" type="date" value={f.born} onChange={set("born")} />
            </div>
          </div>
          {kind === "DIPLOMA" && (
            <div className="row">
              <div className="field">
                <label htmlFor="title">{t("issuer.diplomaTitle")}</label>
                <input id="title" value={f.title} onChange={set("title")} maxLength={120} />
              </div>
              <div className="field">
                <label htmlFor="year">{t("issuer.year")}</label>
                <input id="year" inputMode="numeric" value={f.year} onChange={set("year")} maxLength={4} />
              </div>
            </div>
          )}
          {kind === "TRANSCRIPT" && (
            <div className="row">
              <div className="field">
                <label htmlFor="level">{t("issuer.level")}</label>
                <input id="level" value={f.level} onChange={set("level")} maxLength={80} />
              </div>
              <div className="field">
                <label htmlFor="fy">{t("issuer.fromYear")}</label>
                <input id="fy" inputMode="numeric" value={f.fromYear} onChange={set("fromYear")} maxLength={4} />
              </div>
              <div className="field">
                <label htmlFor="ty">{t("issuer.toYear")}</label>
                <input id="ty" inputMode="numeric" value={f.toYear} onChange={set("toYear")} maxLength={4} />
              </div>
            </div>
          )}
          {kind === "BIRTH_CERTIFICATE" && (
            <div className="row">
              <div className="field">
                <label htmlFor="place">{t("issuer.place")}</label>
                <input id="place" value={f.place} onChange={set("place")} maxLength={80} />
              </div>
              <div className="field">
                <label htmlFor="mother">{t("issuer.mother")}</label>
                <input id="mother" value={f.mother} onChange={set("mother")} maxLength={80} />
              </div>
              <div className="field">
                <label htmlFor="father">{t("issuer.father")}</label>
                <input id="father" value={f.father} onChange={set("father")} maxLength={80} />
              </div>
            </div>
          )}
          {lvl === "RECONSTRUCTED" && (
            <div className="field">
              <label htmlFor="ev">{t("issuer.evidence")}</label>
              <textarea id="ev" value={f.evidence} onChange={set("evidence")} maxLength={140} />
            </div>
          )}
          {err && (
            <p className="error" role="alert">
              {err}
            </p>
          )}
          <button type="submit" className="seal">
            {t("issuer.sign")}
          </button>
        </form>
      </section>

      <section className="stack">
        {out && result && (
          <>
            <p className="ok">{t("issuer.signed", { key: out.keyLabel })}</p>
            <ResultView result={result} body={out.body} />
            <Qr text={out.url} label="QR" />
            <p className="mono small">{out.url}</p>
            <div className="actions">
              <button
                type="button"
                onClick={() => {
                  if (out.body) stashBody(out.url, out.body);
                  go(`/v#${payloadOf(out.url)}`);
                }}
              >
                {t("verify.check")}
              </button>
              <button type="button" className="ghost" onClick={() => download(`record-${out.recordId}.dokiman.json`, recordFileText(out.url, out.body))}>
                {t("wallet.download")}
              </button>
              {revState !== "done" && (
                <button type="button" className="ghost" disabled={revState === "busy"} onClick={() => void revoke()}>
                  {t("issuer.revoke")}
                </button>
              )}
            </div>
            {revState === "done" && <p className="ok">{t("issuer.revoked")}</p>}
          </>
        )}
      </section>
    </div>
  );
}
