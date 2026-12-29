import type { ReactNode } from 'react'

/**
 * The one way to finish, the same for photos, PDFs and videos: under the picture, where you are looking. Left: what you
 * will get (its size, or what is happening). Right: the main button. The panel on the right stays for settings.
 */
export function DownloadBar({ summary, label, onClick, disabled, secondary, note }: {
  summary: ReactNode; label: string; onClick: () => void; disabled?: boolean
  /** a quieter second choice beside the button, e.g. "Just this one" */
  secondary?: ReactNode
  /** a line under both, e.g. a warning */
  note?: ReactNode
}) {
  return (
    <section className="dl-bar" aria-label="Download">
      <div className="dl-row">
        <div className="dl-sum" aria-live="polite">{summary}</div>
        <div className="dl-acts">
          {secondary}
          <button type="button" className="btn-ink" disabled={disabled} onClick={onClick}>{label}</button>
        </div>
      </div>
      {note}
    </section>
  )
}
