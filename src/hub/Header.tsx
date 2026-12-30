import { PrivacyPill } from './Privacy.tsx'
import { LangPicker } from './LangPicker.tsx'
import { locale } from '../i18n/index.ts'
import { localePath } from '../i18n/detect.ts'
import { t } from '../i18n/index.ts'

/** The logo (home), two ways down the home page (home only), and the privacy pill: the same on every screen. */
export function Header({ home = false }: { home?: boolean }) {
  const root = localePath(locale(), '/')
  return (
    <header className="top">
      <a className="logo" href={root} aria-label={t('HereYouGo, home')}><span className="mark" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 5v18m-7-7 7 7 7-7" /><path d="M6 25v6a3 3 0 0 0 3 3h22a3 3 0 0 0 3-3v-6" /></svg></span>{t('HereYouGo')}</a>
      {home && (
        <nav aria-label={t('On this site')}>
          <a href={`${root}#how`}>{t('How it works')}</a>
          <a href={`${root}#tools`}>{t('All tools')}</a>
        </nav>
      )}
      <LangPicker />
      <PrivacyPill />
    </header>
  )
}
