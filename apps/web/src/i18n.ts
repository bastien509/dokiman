// i18n (I18N-1..3). English is the source; Kreyòl, French and Spanish strings were drafted
// by AI and carry needsReview: true until a native speaker checks them.
import { createContext, useContext } from "react";
import en from "./i18n/en.json";
import es from "./i18n/es.json";
import fr from "./i18n/fr.json";
import ht from "./i18n/ht.json";

export const LANGS = ["en", "ht", "fr", "es"] as const;
export type Lang = (typeof LANGS)[number];
export const LANG_NAMES: Record<Lang, string> = { en: "English", ht: "Kreyòl", fr: "Français", es: "Español" };

type Entry = string | { text: string; needsReview?: boolean };
const CATALOGS: Record<Lang, Record<string, Entry>> = { en, ht, fr, es };

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

export function makeT(lang: Lang): Translate {
  const cat = CATALOGS[lang];
  return (key, vars) => {
    const e = cat[key] ?? (en as Record<string, string>)[key];
    let s = e === undefined ? key : typeof e === "string" ? e : e.text;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  };
}

/** True when any string of this language still waits for a native speaker's review. */
export const needsReview = (lang: Lang) =>
  Object.values(CATALOGS[lang]).some((e) => typeof e !== "string" && e.needsReview === true);

export function initialLang(): Lang {
  try {
    const saved = localStorage.getItem("dokiman.lang");
    if (saved && (LANGS as readonly string[]).includes(saved)) return saved as Lang;
  } catch {
    /* storage blocked */
  }
  return "en";
}
export function saveLang(l: Lang) {
  try {
    localStorage.setItem("dokiman.lang", l);
  } catch {
    /* storage blocked */
  }
}

export const I18n = createContext<{ lang: Lang; t: Translate }>({ lang: "en", t: makeT("en") });
export const useI18n = () => useContext(I18n);
export const catalogKeys = (lang: Lang) => Object.keys(CATALOGS[lang]);
