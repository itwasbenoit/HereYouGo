import { t } from '../i18n/index.ts'
/** The row above a bench: where you came from, and what was left out. Never part of a card. */
export function BenchCrumb({ onBack, skipped = 0 }: { onBack?: () => void; /** files that did not fit this bench */ skipped?: number }) {
  if (!onBack && !skipped) return null
  return (
    <nav className="crumb" aria-label={t('Breadcrumb')}>
      {onBack && <button type="button" className="link solo" onClick={onBack}>{t('← Back')}</button>}
      {skipped > 0 && <span className="crumb-note">{t('{n, plural, one {# file} other {# files}} left out', { n: skipped })}</span>}
    </nav>
  )
}
