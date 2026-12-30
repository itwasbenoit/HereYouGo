import { useEffect, useRef, useState, type ReactNode } from 'react'
import { canShareFiles } from '../lib/files.ts'
import { t } from '../i18n/index.ts'

/** On a phone the file goes to the share sheet (Save Image, Save to Files…), so the button says "Save", not "Download". */
/** A "Download …" label in the page's language; on a phone the same sentence with "Save" (catalogs carry both: "Download X" and "Save X"). */
export const dl = (label: string, vars?: Record<string, string | number>) => t(canShareFiles() ? label.replace(/^Download\b/, 'Save') : label, vars)

/**
 * The one way to finish, the same for photos, PDFs and videos: under the picture, where you are looking. Left: what you
 * will get (its size, or what is happening). Right: the main button. The panel on the right stays for settings.
 * On a phone it is a slim dock fixed to the bottom; `note` is therefore NOT inside it, it sits in the page flow after it.
 */
export function DownloadBar({ summary, label, onClick, disabled, secondary, note }: {
  summary: ReactNode; label: string; onClick: () => void; disabled?: boolean
  /** a quieter second choice beside the button, e.g. "Just this one" */
  secondary?: ReactNode
  /** a line under both, e.g. a warning */
  note?: ReactNode
}) {
  // On a phone the bar is inline, right under the picture. When that spot is out of view (above or below) it docks to the bottom edge.
  const slot = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLElement>(null)
  const [stuck, setStuck] = useState(false)
  const [h, setH] = useState(0)
  useEffect(() => {
    const el = slot.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const small = matchMedia('(max-width: 900px)')
    const io = new IntersectionObserver(([e]) => setStuck(small.matches && !e.isIntersecting))
    io.observe(el)
    const off = () => !small.matches && setStuck(false)
    small.addEventListener('change', off)
    return () => { io.disconnect(); small.removeEventListener('change', off) }
  }, [])
  useEffect(() => { if (!stuck && bar.current) setH(bar.current.offsetHeight) })
  return (
    <>
      <div className="dl-slot" ref={slot} style={stuck && h ? { minHeight: h } : undefined}>
      <section className={`dl-bar${stuck ? ' stuck' : ''}`} ref={bar} aria-label={t('Save your file')}>
        <div className="dl-row">
          <div className="dl-sum" aria-live="polite">{summary}</div>
          <div className="dl-acts">
            {secondary}
            <button type="button" className="btn-ink" disabled={disabled} onClick={onClick}>{label}</button>
          </div>
        </div>
      </section>
      </div>
      {note}
    </>
  )
}
