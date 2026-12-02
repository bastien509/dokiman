import { useI18n } from "../i18n";

export function Security() {
  const { t } = useI18n();
  const list = (prefix: string) => (
    <ul>
      {[1, 2, 3, 4]
        .map((n) => `${prefix}.${n}`)
        .filter((k) => t(k) !== k)
        .map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
    </ul>
  );
  return (
    <div className="stack">
      <h1>{t("security.title")}</h1>
      <p className="lead">{t("security.lead")}</p>
      <div className="grid grid-2">
        <div className="card">
          <h2>{t("security.cannot")}</h2>
          {list("security.cannot")}
        </div>
        <div className="card">
          <h2>{t("security.can")}</h2>
          {list("security.can")}
        </div>
      </div>
      <div className="card">
        <h2>{t("security.limits")}</h2>
        {list("security.limits")}
      </div>
    </div>
  );
}
