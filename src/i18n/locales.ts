// The languages the site speaks. Pure data: used by the app and by the build (build/toolPages.ts).
export interface LocaleInfo {
  /** URL segment and catalog file name: /es/, /zh-hans/ */
  code: string
  /** BCP 47 tag for <html lang>, hreflang and Intl */
  tag: string
  /** the name in its own language, for the picker */
  name: string
  /** Open Graph locale */
  og: string
}

export const LOCALES = [
  { code: 'en', tag: 'en', name: 'English', og: 'en_US' },
  { code: 'es', tag: 'es', name: 'Español', og: 'es_ES' },
  { code: 'pt', tag: 'pt-BR', name: 'Português (Brasil)', og: 'pt_BR' },
  { code: 'fr', tag: 'fr', name: 'Français', og: 'fr_FR' },
  { code: 'de', tag: 'de', name: 'Deutsch', og: 'de_DE' },
  { code: 'it', tag: 'it', name: 'Italiano', og: 'it_IT' },
  { code: 'id', tag: 'id', name: 'Bahasa Indonesia', og: 'id_ID' },
  { code: 'tr', tag: 'tr', name: 'Türkçe', og: 'tr_TR' },
  { code: 'pl', tag: 'pl', name: 'Polski', og: 'pl_PL' },
  { code: 'nl', tag: 'nl', name: 'Nederlands', og: 'nl_NL' },
  { code: 'vi', tag: 'vi', name: 'Tiếng Việt', og: 'vi_VN' },
  { code: 'ru', tag: 'ru', name: 'Русский', og: 'ru_RU' },
  { code: 'uk', tag: 'uk', name: 'Українська', og: 'uk_UA' },
  { code: 'ja', tag: 'ja', name: '日本語', og: 'ja_JP' },
  { code: 'ko', tag: 'ko', name: '한국어', og: 'ko_KR' },
  { code: 'zh-hans', tag: 'zh-Hans', name: '简体中文', og: 'zh_CN' },
  { code: 'zh-hant', tag: 'zh-Hant', name: '繁體中文', og: 'zh_TW' },
] as const satisfies readonly LocaleInfo[]

export type LocaleCode = (typeof LOCALES)[number]['code']
export const DEFAULT_LOCALE: LocaleCode = 'en'
export const localeInfo = (code: string): LocaleInfo => LOCALES.find((l) => l.code === code) ?? LOCALES[0]
export const isLocale = (code: string): code is LocaleCode => LOCALES.some((l) => l.code === code)

/** The locale a browser language tag (es-MX, zh-TW, pt-PT) is closest to, if we speak it. */
export function matchTag(tag: string): LocaleCode | undefined {
  const t = tag.toLowerCase()
  if (t.startsWith('zh')) return /hant|-tw|-hk|-mo/.test(t) ? 'zh-hant' : 'zh-hans'
  if (t === 'nb' || t.startsWith('nb-') || t === 'no') return undefined
  if (t === 'in' || t.startsWith('in-')) return 'id'
  const base = t.split('-')[0]
  return LOCALES.find((l) => l.code === base)?.code
}
