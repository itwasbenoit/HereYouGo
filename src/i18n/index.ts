// t('English text') returns the text in the page's language. The English text is the key, so a missing translation
// shows English and the code reads as it will on screen. Two meanings of one English word get a context after §: 'Free§price'
// is "Free" in English and its own entry in a catalog. Plurals and values: t('{n, plural, one {# file} other {# files}}', { n }).
// The language is fixed for a page load (changing it navigates), so t() is a plain function usable anywhere.
import { format, type Vars } from './format.ts'
import { DEFAULT_LOCALE, localeInfo, type LocaleCode } from './locales.ts'

let code: LocaleCode = DEFAULT_LOCALE
let tag = 'en'
let messages: Record<string, string> = {}

export function setLocale(next: LocaleCode, catalog: Record<string, string> = {}) {
  code = next
  tag = localeInfo(next).tag
  messages = catalog
}

export const locale = () => code
/** BCP 47 tag, for Intl and the lang attribute */
export const localeTag = () => tag

export function t(source: string, vars?: Vars): string {
  return format(messages[source] ?? source.replace(/§.*$/, ''), vars, tag)
}

/** Numbers and dates in the page's language. */
export const num = (n: number, opts?: Intl.NumberFormatOptions) => new Intl.NumberFormat(tag, opts).format(n)
export const list = (items: string[]) => new Intl.ListFormat(tag, { style: 'long', type: 'conjunction' }).format(items)
