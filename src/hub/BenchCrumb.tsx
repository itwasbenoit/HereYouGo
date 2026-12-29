/** The row above a bench: where you came from, and what was left out. Never part of a card. */
export function BenchCrumb({ onBack, skipped = 0 }: { onBack?: () => void; /** files that did not fit this bench */ skipped?: number }) {
  if (!onBack && !skipped) return null
  return (
    <nav className="crumb" aria-label="Breadcrumb">
      {onBack && <button type="button" className="link solo" onClick={onBack}>← Back</button>}
      {skipped > 0 && <span className="crumb-note">{skipped} {skipped === 1 ? 'file' : 'files'} left out</span>}
    </nav>
  )
}
