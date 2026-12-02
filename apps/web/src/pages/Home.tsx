import type { TrustState } from "../App";
import { check, Link, Stamp } from "../components";
import { useI18n } from "../i18n";
import { payloadOf, stashBody, useDemoRecords } from "../lib/demo-client";
import { useRouter } from "../router";

const FACTS = [
  ["home.fact1", "https://news.un.org/en/story/2025/02/1160641", "UNICEF / UN News"],
  ["home.fact2", "https://news.un.org/en/story/2025/10/1166059", "UNICEF / UN News"],
  ["home.fact3", "https://hyperallergic.com/armed-groups-in-haiti-ransack-national-library", "Hyperallergic"],
] as const;

export function Home({ trust }: { trust: TrustState }) {
  const { t } = useI18n();
  const { go } = useRouter();
  const demos = useDemoRecords();

  const open = (url: string, body: unknown) => {
    if (body) stashBody(url, body);
    go(`/v#${payloadOf(url)}`);
  };

  return (
    <>
      <section className="hero">
        <div>
          <p className="kicker">{t("home.kicker")}</p>
          <h1>{t("home.title")}</h1>
          <p className="lead">{t("home.lead")}</p>
          <div className="actions">
            <Link to="/v" className="btn">
              {t("home.cta.verify")}
            </Link>
            <Link to="/wallet" className="btn ghost">
              {t("home.cta.wallet")}
            </Link>
            <Link to="/issuer" className="btn ghost">
              {t("home.cta.issuer")}
            </Link>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="paper-sheet back" />
          <div className="paper-sheet">
            <p className="muted small">Université DEMO Lumière</p>
            <h3>Relevé de notes</h3>
            <div className="sheet-lines">
              <span style={{ width: "92%" }} />
              <span style={{ width: "78%" }} />
              <span style={{ width: "85%" }} />
              <span style={{ width: "60%" }} />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
              <Stamp trust="RECONSTRUCTED" />
            </div>
            <div className="burn" />
          </div>
        </div>
      </section>

      <section className="section">
        <h2>{t("home.story.title")}</h2>
        <p className="lead">{t("home.story.text")}</p>
        <div className="grid grid-2">
          {(demos ?? []).map((d) => {
            const r = trust.status === "ready" ? check(trust.snap, d.url, d.body ?? undefined) : undefined;
            const card = r?.card;
            return (
              <article key={d.slug} className="card">
                <div className="record">
                  <div>
                    <p className="muted small">{card ? t(`type.${card.type}`) : "…"}</p>
                    <h3>{card?.holder.name ?? "…"}</h3>
                    {r && (
                      <p className={`chip ${r.verdict === "VALID" ? "good" : r.verdict === "REVOKED" || r.verdict === "ALTERED" ? "bad" : "warn"}`}>
                        {t(`verdict.${r.verdict}`)}
                      </p>
                    )}
                    {card && <p className="small muted">{t(`trust.${card.trust}.about`)}</p>}
                  </div>
                  {card && <Stamp trust={card.trust} small />}
                </div>
                <div className="record-actions">
                  <button type="button" onClick={() => open(d.url, d.body)}>
                    {t("verify.check")}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        {trust.status === "loading" && <p className="muted">{t("registry.loading")}</p>}
      </section>

      <section className="section">
        <h2>{t("home.facts.title")}</h2>
        <div className="grid grid-3">
          {FACTS.map(([k, href, src]) => (
            <div key={k} className="fact">
              <p>{t(k)}</p>
              <a className="small" href={href} rel="noreferrer">
                {t("home.fact.source")}: {src}
              </a>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <h2>{t("home.trust.title")}</h2>
        <div className="grid grid-3">
          {(["ISSUED", "RECONSTRUCTED", "DECLARED"] as const).map((lvl) => (
            <div key={lvl} className="card record">
              <div>
                <h3>{t(`trust.${lvl}`)}</h3>
                <p className="small">{t(`trust.${lvl}.about`)}</p>
              </div>
              <Stamp trust={lvl} small />
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <h2>{t("home.how.title")}</h2>
        <div className="steps">
          {(["home.how.1", "home.how.2", "home.how.3"] as const).map((k) => (
            <div key={k} className="step">
              <p>{t(k)}</p>
            </div>
          ))}
        </div>
        <p className="noai">{t("home.noai")}</p>
      </section>
    </>
  );
}
