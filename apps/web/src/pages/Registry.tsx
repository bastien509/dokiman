import type { TrustState } from "../App";
import { useI18n } from "../i18n";

export function Registry({ trust }: { trust: TrustState }) {
  const { t } = useI18n();
  if (trust.status === "loading") return <p className="muted">{t("registry.loading")}</p>;
  if (trust.status === "error") return <p className="error">{t("registry.none")}</p>;
  const s = trust.snap;
  const n = s.registryEntries.length + s.revocationEntries.length;
  const issuers = [...s.registry.issuers.values()];
  const keys = [...s.registry.keys.values()];

  return (
    <div className="stack">
      <h1>{t("registry.title")}</h1>
      <p className="lead">{t("registry.lead")}</p>
      {s.problem ? (
        <p className="error" role="alert">
          {t("registry.failed", { detail: s.problem })}
        </p>
      ) : (
        <p className="chip good">{t("registry.verified", { n })}</p>
      )}
      {s.offline && <p className="review">{t("registry.offline")}</p>}

      <div className="grid grid-2">
        <div className="card">
          <h3>{t("registry.head")}</h3>
          <p className="small muted">registry · seq {s.registryHead.seq}</p>
          <p className="mono">{s.registryHead.hash}</p>
          <p className="small muted">revocations · seq {s.revocationHead.seq}</p>
          <p className="mono">{s.revocationHead.hash}</p>
        </div>
        <div className="card">
          <h3>{t("registry.operator")}</h3>
          <p className="mono">{s.operatorPublicKey}</p>
          <p className="small muted">{t("verify.snapshot", { time: new Date(s.fetchedAt).toLocaleString() })}</p>
        </div>
      </div>

      <h2>{t("registry.issuers")}</h2>
      <div className="grid grid-2">
        {issuers.map((i) => (
          <div key={i.issuerId} className="card">
            <h3>{i.name}</h3>
            <p className="small muted">
              {t(`registry.kind.${i.kind}`)} · {i.country} · <span className="mono">{i.issuerId}</span>
            </p>
            <ul className="small">
              {keys
                .filter((k) => k.issuerId === i.issuerId)
                .map((k) => (
                  <li key={k.keyId}>
                    <span className="mono">{k.keyId}</span> · {k.label} · {t("registry.validFrom", { date: k.validFrom })} ·{" "}
                    {k.compromised ? t("registry.keyCompromised") : k.retiredOn ? t("registry.keyRetired", { date: k.retiredOn }) : t("registry.keyActive")}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>

      <h2>{t("registry.revoked")}</h2>
      <div className="card">
        {[...s.revocations.records.values()].map((r) => (
          <p key={`${r.issuerId}/${r.recordId}`} className="small">
            <span className="mono">{r.recordId}</span> · {r.issuerId} · {r.reason} · {r.at}
          </p>
        ))}
      </div>

      <h2>{t("registry.entries")}</h2>
      <div className="card">
        {[...s.registryEntries, ...s.revocationEntries].map((e) => (
          <div key={`${e.stream}-${e.seq}`} className="log-entry">
            <span className="seq">
              {e.stream === "registry" ? "R" : "V"}
              {e.seq}
            </span>
            <div>
              <span className="op">{e.op}</span> <span className="small muted">{e.at}</span>
              <div className="mono small muted">prev {e.prev.slice(0, 24)}…</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
