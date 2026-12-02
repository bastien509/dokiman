import { useState } from "react";
import type { TrustState } from "../App";
import { check, Qr, Stamp } from "../components";
import { useI18n } from "../i18n";
import { payloadOf, stashBody, useDemoRecords } from "../lib/demo-client";
import { download, parseRecordFile, recordFileText, recordIdOf, type WalletEntry, type WalletRecord } from "../lib/records";
import { cleanPhoto, createShare, createWallet, lastWalletId, newItemId, type OpenWallet, openWallet, saveWallet, WalletError } from "../lib/wallet";
import { useRouter } from "../router";

export function WalletPage({ trust, wallet, setWallet }: { trust: TrustState; wallet: OpenWallet | null; setWallet: (w: OpenWallet | null) => void }) {
  const { t } = useI18n();
  if (!wallet) return <Gate onOpen={setWallet} />;
  return <Open trust={trust} wallet={wallet} setWallet={setWallet} t={t} />;
}

function Gate({ onOpen }: { onOpen: (w: OpenWallet) => void }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"new" | "open">(lastWalletId() ? "open" : "new");
  const [code, setCode] = useState(lastWalletId());
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();

  const submit = async () => {
    setErr(undefined);
    if ([...p1].length < 12) return setErr(t("wallet.tooShort"));
    if (mode === "new" && p1 !== p2) return setErr(t("wallet.mismatch"));
    setBusy(true);
    try {
      onOpen(mode === "new" ? await createWallet(p1) : await openWallet(code, p1));
    } catch (e) {
      setErr(e instanceof WalletError && e.message === "NOT_FOUND" ? t("wallet.notFound") : e instanceof WalletError ? t("wallet.wrong") : t("common.error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="split">
      <section>
        <h1>{t("wallet.title")}</h1>
        <p className="lead">{t("wallet.lead")}</p>
        <p className="notice">{t("wallet.noRecovery")}</p>
      </section>
      <section className="card">
        <div className="actions" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "new"} className={mode === "new" ? "" : "ghost"} onClick={() => setMode("new")}>
            {t("wallet.new")}
          </button>
          <button type="button" role="tab" aria-selected={mode === "open"} className={mode === "open" ? "" : "ghost"} onClick={() => setMode("open")}>
            {t("wallet.existing")}
          </button>
        </div>
        <form
          style={{ marginTop: 16 }}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {mode === "open" && (
            <div className="field">
              <label htmlFor="code">{t("wallet.code")}</label>
              <input id="code" className="mono" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} />
            </div>
          )}
          <div className="field">
            <label htmlFor="p1">{t("wallet.passphrase")}</label>
            <input id="p1" type="password" value={p1} onChange={(e) => setP1(e.target.value)} autoComplete={mode === "new" ? "new-password" : "current-password"} />
          </div>
          {mode === "new" && (
            <div className="field">
              <label htmlFor="p2">{t("wallet.passphraseAgain")}</label>
              <input id="p2" type="password" value={p2} onChange={(e) => setP2(e.target.value)} autoComplete="new-password" />
            </div>
          )}
          {err && (
            <p className="error" role="alert">
              {err}
            </p>
          )}
          <button type="submit" disabled={busy}>
            {busy ? t("wallet.busy") : t(mode === "new" ? "wallet.create" : "wallet.unlock")}
          </button>
        </form>
      </section>
    </div>
  );
}

function Open({ trust, wallet, setWallet, t }: { trust: TrustState; wallet: OpenWallet; setWallet: (w: OpenWallet | null) => void; t: (k: string, v?: Record<string, string | number>) => string }) {
  const { go } = useRouter();
  const demos = useDemoRecords();
  const [status, setStatus] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [qrFor, setQrFor] = useState<string>();
  const [share, setShare] = useState<{ url: string }>();
  const [link, setLink] = useState("");
  const [photoDoc, setPhotoDoc] = useState<"PASSPORT" | "OTHER_ID">("PASSPORT");
  const [copied, setCopied] = useState(false);

  const persist = async (entries: Map<string, WalletEntry>) => {
    setBusy(true);
    try {
      const { synced, wallet: next } = await saveWallet({ ...wallet, entries });
      setWallet(next);
      setStatus(t(synced ? "wallet.saved" : "wallet.savedLocal"));
    } finally {
      setBusy(false);
    }
  };

  const hasRecord = (url: string) => {
    const id = recordIdOf(url);
    return [...wallet.entries.values()].some((e) => e.kind === "record" && recordIdOf(e.url) === id);
  };

  const addRecords = async (recs: { url: string; body?: unknown }[]) => {
    const next = new Map(wallet.entries);
    let added = 0;
    for (const r of recs) {
      const id = recordIdOf(r.url);
      if (!id) {
        setStatus(t("wallet.badRecord"));
        continue;
      }
      if (hasRecord(r.url)) {
        setStatus(t("wallet.duplicate"));
        continue;
      }
      next.set(`rec-${id}`, { kind: "record", url: r.url, ...(r.body ? { body: r.body } : {}), addedAt: new Date().toISOString() });
      added++;
    }
    if (added) await persist(next);
  };

  const remove = async (itemId: string) => {
    const next = new Map(wallet.entries);
    next.delete(itemId);
    await persist(next);
  };

  const addPhoto = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const dataUrl = await cleanPhoto(f);
      const next = new Map(wallet.entries);
      next.set(newItemId("photo"), { kind: "photo", doc: photoDoc, dataUrl, addedAt: new Date().toISOString() });
      await persist(next);
      setStatus(t("wallet.photoStripped"));
    } catch {
      setStatus(t("common.error"));
    } finally {
      setBusy(false);
    }
  };

  const shareAll = async () => {
    const records = [...wallet.entries.values()].filter((e): e is WalletRecord => e.kind === "record").map((r) => ({ url: r.url, body: r.body }));
    setBusy(true);
    try {
      setShare(await createShare({ records }, 7));
    } catch {
      setStatus(t("common.error"));
    } finally {
      setBusy(false);
    }
  };

  const entries = [...wallet.entries.entries()];
  const snap = trust.status === "ready" ? trust.snap : undefined;

  return (
    <div className="stack">
      <div className="record">
        <div>
          <h1>{t("wallet.title")}</h1>
          <p className="muted small">
            {t("wallet.code")}: <span className="mono">{wallet.id}</span>
          </p>
          <p className="small muted">{t("wallet.codeHint")}</p>
        </div>
        <button type="button" className="ghost" onClick={() => setWallet(null)}>
          {t("wallet.lock")}
        </button>
      </div>
      {status && (
        <p className="ok" role="status">
          {status}
        </p>
      )}

      {entries.length === 0 && <p className="muted">{t("wallet.empty")}</p>}
      <div className="record-list">
        {entries.map(([itemId, e]) => {
          if (e.kind === "photo") {
            return (
              <article key={itemId} className="card record">
                <div>
                  <p className="muted small">{t(e.doc === "PASSPORT" ? "wallet.photoPassport" : "wallet.photoOther")}</p>
                  <img src={e.dataUrl} alt={t(e.doc === "PASSPORT" ? "wallet.photoPassport" : "wallet.photoOther")} style={{ maxWidth: 220, borderRadius: 8 }} />
                  <div className="record-actions">
                    <button type="button" className="ghost" onClick={() => void remove(itemId)} disabled={busy}>
                      {t("wallet.remove")}
                    </button>
                  </div>
                </div>
              </article>
            );
          }
          const r = snap ? check(snap, e.url, e.body) : undefined;
          const card = r?.card;
          return (
            <article key={itemId} className="card">
              <div className="record">
                <div>
                  <p className="muted small">{card ? t(`type.${card.type}`) : ""}</p>
                  <h3>{card?.holder.name ?? "…"}</h3>
                  {r && (
                    <p className={`chip ${r.verdict === "VALID" ? "good" : r.verdict === "REVOKED" || r.verdict === "ALTERED" ? "bad" : "warn"}`}>
                      {t(`verdict.${r.verdict}`)}
                    </p>
                  )}
                </div>
                {card && <Stamp trust={card.trust} small />}
              </div>
              {qrFor === itemId && <Qr text={e.url} label={t("wallet.showQr")} />}
              <div className="record-actions">
                <button
                  type="button"
                  onClick={() => {
                    if (e.body) stashBody(e.url, e.body);
                    go(`/v#${payloadOf(e.url)}`);
                  }}
                >
                  {t("wallet.check")}
                </button>
                <button type="button" className="ghost" onClick={() => setQrFor(qrFor === itemId ? undefined : itemId)}>
                  {t("wallet.showQr")}
                </button>
                <button type="button" className="ghost" onClick={() => download(`${card?.type.toLowerCase() ?? "record"}-${card?.id ?? "x"}.dokiman.json`, recordFileText(e.url, e.body))}>
                  {t("wallet.download")}
                </button>
                <button type="button" className="ghost" onClick={() => void remove(itemId)} disabled={busy}>
                  {t("wallet.remove")}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <section className="card stack">
        <div className="actions">
          <button type="button" className="seal" disabled={busy || !demos?.length} onClick={() => void addRecords((demos ?? []).map((d) => ({ url: d.url, body: d.body ?? undefined })))}>
            {t("wallet.addDemo")}
          </button>
          {entries.some(([, e]) => e.kind === "record") && (
            <button type="button" className="ghost" disabled={busy} onClick={() => void shareAll()}>
              {t("wallet.share")}
            </button>
          )}
        </div>
        {share && (
          <div className="notice">
            <p className="small">{t("wallet.shareReady")}</p>
            <p className="mono">{share.url}</p>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                void navigator.clipboard?.writeText(share.url).then(() => setCopied(true));
              }}
            >
              {t(copied ? "wallet.copied" : "wallet.copy")}
            </button>
          </div>
        )}
        <form
          onSubmit={(ev) => {
            ev.preventDefault();
            if (link.trim()) void addRecords([{ url: link.trim() }]).then(() => setLink(""));
          }}
        >
          <label htmlFor="addlink">{t("wallet.addLink")}</label>
          <div className="actions">
            <input id="addlink" value={link} onChange={(ev) => setLink(ev.target.value)} style={{ flex: 1, minWidth: 220 }} autoComplete="off" />
            <button type="submit" className="ghost" disabled={busy}>
              {t("wallet.addLink")}
            </button>
          </div>
        </form>
        <div className="actions">
          <label className="btn ghost" style={{ margin: 0 }}>
            {t("wallet.addFile")}
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={async (ev) => {
                const f = ev.target.files?.[0];
                if (!f || f.size > 1_000_000) return;
                const rf = parseRecordFile(await f.text());
                if (!rf) return setStatus(t("wallet.badRecord"));
                await addRecords([{ url: rf.url, body: rf.body }]);
              }}
            />
          </label>
        </div>
        <div className="row">
          <div>
            <label htmlFor="photodoc">{t("wallet.photoKind")}</label>
            <select id="photodoc" value={photoDoc} onChange={(ev) => setPhotoDoc(ev.target.value as "PASSPORT" | "OTHER_ID")}>
              <option value="PASSPORT">{t("wallet.photoPassport")}</option>
              <option value="OTHER_ID">{t("wallet.photoOther")}</option>
            </select>
          </div>
          <div style={{ display: "flex", alignItems: "flex-end" }}>
            <label className="btn ghost" style={{ margin: 0, width: "100%" }}>
              {t("wallet.addPhoto")}
              <input type="file" accept="image/*" className="sr-only" onChange={(ev) => void addPhoto(ev.target.files?.[0])} />
            </label>
          </div>
        </div>
      </section>
    </div>
  );
}
