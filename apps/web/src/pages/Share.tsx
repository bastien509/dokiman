import { useEffect, useState } from "react";
import type { TrustState } from "../App";
import { check, ResultView } from "../components";
import { useI18n } from "../i18n";
import { openShare } from "../lib/wallet";

interface SharePayload {
  records?: { url: string; body?: unknown }[];
}

export function Share({ trust, id, keyText }: { trust: TrustState; id: string; keyText: string }) {
  const { t } = useI18n();
  const [state, setState] = useState<{ kind: "loading" } | { kind: "error"; key: string } | { kind: "ok"; payload: SharePayload; expiresAt: string }>({ kind: "loading" });

  useEffect(() => {
    if (!keyText) return setState({ kind: "error", key: "share.badKey" });
    openShare(id, keyText)
      .then((r) => {
        if (r === "GONE") setState({ kind: "error", key: "share.gone" });
        else if (r === "BAD_KEY") setState({ kind: "error", key: "share.badKey" });
        else setState({ kind: "ok", payload: r.payload as SharePayload, expiresAt: r.expiresAt });
      })
      .catch(() => setState({ kind: "error", key: "common.error" }));
  }, [id, keyText]);

  return (
    <div className="stack">
      <h1>{t("share.title")}</h1>
      {state.kind === "loading" && <p className="muted">{t("common.loading")}</p>}
      {state.kind === "error" && <p className="error">{t(state.key)}</p>}
      {state.kind === "ok" && trust.status === "ready" && (
        <>
          <p className="lead">{t("share.lead")}</p>
          <div className="grid grid-2">
            {(state.payload.records ?? []).slice(0, 50).map((r, i) => (
              <div key={i} className="card">
                <ResultView result={check(trust.snap, String(r.url), r.body)} body={r.body} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
