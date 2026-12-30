// Which language this page speaks. Pure: the caller hands in the path, the saved choice and the browser's languages.
import { DEFAULT_LOCALE, isLocale, matchTag, LOCALES, type LocaleCode } from './locales.ts'

export const STORAGE_KEY = 'hereyougo:lang'

/** The language in the URL (/es/ or /es/anything), if there is one. */
export function localeFromPath(pathname: string): LocaleCode | undefined {
  const first = pathname.split('/')[1]?.toLowerCase()
  return first && first !== 'en' && isLocale(first) ? first : undefined
}

/** The path without its language prefix: /es/ becomes /, /es/merge-pdf/ becomes /merge-pdf/. */
export function stripLocale(pathname: string): string {
  return localeFromPath(pathname) ? pathname.replace(/^\/[^/]+/, '') || '/' : pathname
}

/** URL path of a page in a language: English has no prefix. */
export const localePath = (code: LocaleCode, path = '/') => (code === 'en' ? path : `/${code}${path}`)

/** Order of trust: the URL, then the person's saved choice, then the browser's languages, then English. */
export function resolveLocale(pathname: string, saved: string | null | undefined, browser: readonly string[]): LocaleCode {
  const fromUrl = localeFromPath(pathname)
  if (fromUrl) return fromUrl
  if (saved && isLocale(saved)) return saved
  for (const tag of browser) { const m = matchTag(tag); if (m) return m }
  return DEFAULT_LOCALE
}

export const ALL_CODES: readonly LocaleCode[] = LOCALES.map((l) => l.code)
