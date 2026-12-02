import { useEffect, useRef, useState } from "react";
import type { TrustState } from "../App";
import { check, ResultView } from "../components";
import { useI18n } from "../i18n";
import { payloadOf, stashBody, takeBody } from "../lib/demo-client";
import { parseRecordFile, tamperLink } from "../lib/records";
import { useRouter } from "../router";

type Detector = { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> };
type DetectorCtor = new (opts: { formats: string[] }) => Detector;

export function Verify({ trust, hash }: { trust: TrustState; hash: string }) {
  const { t } = useI18n();
  const { go } = useRouter();
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string>();
  const [tampered, setTampered] = useState<{ from: string; to: string }>();
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const body = hash ? takeBody(hash) : undefined;

  useEffect(() => setTampered(undefined), [hash]);

  const openPayload = (input: string, b?: unknown) => {
    const payload = payloadOf(input.trim());
    if (b) stashBody(`#${payload}`, b);
    go(`/v#${payload}`);
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 1_000_000) return setMsg(t("wallet.badRecord"));
    const rf = parseRecordFile(await f.text());
    if (!rf) return setMsg(t("wallet.badRecord"));
    setMsg(undefined);
    openPayload(rf.url, rf.body);
  };

  // Camera scan: BarcodeDetector where the browser has it. Never the only path (A11Y):
  // a phone's camera app opens the QR link directly, and paste / file always work.
  useEffect(() => {
    if (!scanning) return;
    const Ctor = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    if (!Ctor) {
      setMsg(t("verify.scanUnsupported"));
      setScanning(false);
      return;
    }
    let stream: MediaStream | undefined;
    let stop = false;
    const detector = new Ctor({ formats: ["qr_code"] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        const v = videoRef.current!;
        v.srcObject = stream;
        await v.play();
        while (!stop) {
          const codes = await detector.detect(v).catch(() => []);
          const hit = codes.find((c) => c.rawValue.includes("#") || /^[A-Za-z0-9_-]{40,}$/.test(c.rawValue));
          if (hit) {
            stop = true;
            setScanning(false);
            openPayload(hit.rawValue);
            break;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        setMsg(t("verify.cameraDenied"));
        setScanning(false);
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((tr) => tr.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanning]);

  if (trust.status === "loading") return <p className="muted">{t("registry.loading")}</p>;
  if (trust.status === "error") return <p className="error">{t("registry.none")}</p>;
  const snap = trust.snap;

  const result = hash ? check(snap, hash, body) : undefined;

  const doTamper = () => {
    const r = tamperLink(`https://x/v#${hash}`);
    if (!r) return;
    setTampered({ from: r.from, to: r.to });
    history.replaceState(null, "", `/v#${payloadOf(r.url)}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };

  return (
    <div className="split">
      <section className="stack">
        <h1>{t("verify.title")}</h1>
        <p className="lead">{t("verify.lead")}</p>
        {snap.offline && <p className="review">{t("registry.offline")}</p>}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) openPayload(text);
          }}
        >
          <div className="field">
            <label htmlFor="link">{t("verify.paste")}</label>
            <input id="link" value={text} onChange={(e) => setText(e.target.value)} placeholder="https://dokiman.amah.ai/v#AQE…" autoComplete="off" />
          </div>
          <div className="actions">
            <button type="submit">{t("verify.check")}</button>
            <label className="btn ghost" style={{ margin: 0 }}>
              {t("verify.openFile")}
              <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
            </label>
            <button type="button" className="ghost" onClick={() => setScanning((s) => !s)}>
              {t(scanning ? "verify.scanStop" : "verify.scan")}
            </button>
          </div>
        </form>
        {scanning && <video ref={videoRef} className="scan" muted playsInline />}
        {msg && <p className="error">{msg}</p>}
      </section>

      <section>
        {result ? (
          <div className="stack">
            <ResultView result={result} body={body} />
            {tampered && <p className="tamper-note">{t("verify.tampered", { from: tampered.from, to: tampered.to })}</p>}
            <div className="actions">
              {result.card && !tampered && result.verdict !== "ALTERED" && (
                <button type="button" className="seal" onClick={doTamper} title={t("verify.tamperHint")}>
                  {t("verify.tamper")}
                </button>
              )}
              <button type="button" className="ghost" onClick={() => go("/v")}>
                {t("verify.another")}
              </button>
            </div>
            {result.card && !tampered && <p className="small muted">{t("verify.tamperHint")}</p>}
          </div>
        ) : (
          <div className="card">
            <p className="muted">{t("verify.empty")}</p>
          </div>
        )}
      </section>
    </div>
  );
}
