import { useCallback, useEffect, useMemo, useState } from "react";
import { BrandMark, Link } from "./components";
import { I18n, initialLang, LANG_NAMES, LANGS, type Lang, makeT, needsReview, saveLang } from "./i18n";
import { loadTrust, type TrustSnapshot } from "./lib/trust";
import type { OpenWallet } from "./lib/wallet";
import { Checklists } from "./pages/Checklists";
import { Home } from "./pages/Home";
import { Issuer } from "./pages/Issuer";
import { Registry } from "./pages/Registry";
import { Security } from "./pages/Security";
import { Share } from "./pages/Share";
import { Verify } from "./pages/Verify";
import { WalletPage } from "./pages/Wallet";
import { currentRoute, type Route, RouterCtx } from "./router";

export type TrustState = { status: "loading" } | { status: "ready"; snap: TrustSnapshot } | { status: "error" };

const NAV = [
  ["/", "nav.home"],
  ["/v", "nav.verify"],
  ["/wallet", "nav.wallet"],
  ["/checklists", "nav.checklists"],
  ["/issuer", "nav.issuer"],
  ["/registry", "nav.registry"],
  ["/security", "nav.security"],
] as const;

export function App() {
  const [lang, setLang] = useState<Lang>(initialLang);
  const [route, setRoute] = useState<Route>(currentRoute);
  const [trust, setTrust] = useState<TrustState>({ status: "loading" });
  const [wallet, setWallet] = useState<OpenWallet | null>(null);
  const t = useMemo(() => makeT(lang), [lang]);

  const refreshTrust = useCallback(() => {
    loadTrust()
      .then((snap) => setTrust({ status: "ready", snap }))
      .catch(() => setTrust({ status: "error" }));
  }, []);
  useEffect(refreshTrust, [refreshTrust]);

  useEffect(() => {
    const onPop = () => setRoute(currentRoute());
    window.addEventListener("popstate", onPop);
    window.addEventListener("hashchange", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("hashchange", onPop);
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const go = useCallback((to: string) => {
    history.pushState(null, "", to);
    setRoute(currentRoute());
    window.scrollTo(0, 0);
  }, []);

  const changeLang = (l: Lang) => {
    setLang(l);
    saveLang(l);
  };

  const path = route.path.replace(/\/+$/, "") || "/";
  let page;
  if (path === "/") page = <Home trust={trust} />;
  else if (path === "/v") page = <Verify trust={trust} hash={route.hash} />;
  else if (path === "/wallet") page = <WalletPage trust={trust} wallet={wallet} setWallet={setWallet} />;
  else if (path === "/issuer") page = <Issuer trust={trust} onChanged={refreshTrust} />;
  else if (path === "/registry") page = <Registry trust={trust} />;
  else if (path === "/checklists") page = <Checklists trust={trust} wallet={wallet} />;
  else if (path === "/security") page = <Security />;
  else if (path.startsWith("/s/")) page = <Share trust={trust} id={path.slice(3)} keyText={route.hash} />;
  else page = <Home trust={trust} />;

  return (
    <I18n.Provider value={{ lang, t }}>
      <RouterCtx.Provider value={{ route, go }}>
        <div className="demo-strip" role="note">
          <strong>DEMO</strong> · {t("demo.banner").replace(/^DEMO:\s*/, "").replace(/^DÉMO :\s*/, "")}
        </div>
        <header className="top">
          <div className="wrap">
            <Link to="/" className="brand">
              <BrandMark />
              <span className="brand-name">Dokiman</span>
            </Link>
            <nav className="main" aria-label="Main">
              {NAV.map(([to, key]) => (
                <Link key={to} to={to} current={path === to}>
                  {t(key)}
                </Link>
              ))}
            </nav>
            <div className="lang">
              <label className="sr-only" htmlFor="lang">
                {t("lang.label")}
              </label>
              <select id="lang" value={lang} onChange={(e) => changeLang(e.target.value as Lang)}>
                {LANGS.map((l) => (
                  <option key={l} value={l}>
                    {LANG_NAMES[l]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </header>
        <main id="main">
          <div className="wrap">
            {lang !== "en" && needsReview(lang) && <p className="review">{t("review.notice")}</p>}
            {page}
          </div>
        </main>
        <footer className="bottom">
          <div className="wrap">
            <span>{t("footer.text")}</span>
            <span>
              <a href="https://github.com/bastien509/dokiman">{t("footer.code")}</a>
            </span>
          </div>
        </footer>
      </RouterCtx.Provider>
    </I18n.Provider>
  );
}
