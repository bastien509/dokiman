/**
 * Four catalogs with the same keys (checked by crew-app/tests/test_i18n.py).
 * English is the source; the others are `{ text, needsReview }` until the founder
 * reviews them. Kiro Crew has no Kreyòl locale, so the page has its own switcher and
 * starts from the host locale when it is one of ours.
 */
import { activeLocale } from '@kirocrew/app-sdk'
import en from './i18n/en.json'
import es from './i18n/es.json'
import fr from './i18n/fr.json'
import ht from './i18n/ht.json'

export const LANGS = ['en', 'ht', 'fr', 'es'] as const
export type Lang = (typeof LANGS)[number]
export type MessageKey = keyof typeof en
type Reviewed = Record<string, { text: string; needsReview: boolean }>
const CATALOGS: Record<Exclude<Lang, 'en'>, Reviewed> = { ht, fr, es }
export const LANG_NAMES: Record<Lang, string> = { en: 'English', ht: 'Kreyòl', fr: 'Français', es: 'Español' }

export function initialLang(): Lang {
  let host = 'en'
  try {
    host = activeLocale().slice(0, 2).toLowerCase()
  } catch {
    /* older host without activeLocale */
  }
  return (LANGS as readonly string[]).includes(host) ? (host as Lang) : 'en'
}

export interface Message {
  text: string
  /** True when this is an unreviewed translation; legal and security notices then show English too. */
  needsReview: boolean
  english: string
}

export function message(lang: Lang, key: MessageKey): Message {
  const english = en[key]
  if (lang === 'en') return { text: english, needsReview: false, english }
  const m = CATALOGS[lang][key]
  return m ? { text: m.text, needsReview: m.needsReview, english } : { text: english, needsReview: false, english }
}

export const translator = (lang: Lang) => (key: MessageKey) => message(lang, key).text
