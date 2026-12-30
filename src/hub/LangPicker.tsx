import { t, locale } from '../i18n/index.ts'
import { chooseLocale } from '../i18n/load.ts'
import { LOCALES, isLocale } from '../i18n/locales.ts'

/** The language of the page. A plain native select: it works with every keyboard and screen reader, and each language is named in itself. */
export function LangPicker() {
  return (
    <label className="lang">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" /></svg>
      <span className="sr-only">{t('Language')}</span>
      <select value={locale()} onChange={(e) => { if (isLocale(e.target.value)) chooseLocale(e.target.value) }}>
        {LOCALES.map((l) => <option key={l.code} value={l.code} lang={l.tag}>{l.name}</option>)}
      </select>
    </label>
  )
}
