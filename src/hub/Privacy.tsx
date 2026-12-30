import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n/index.ts'

/** The privacy promise in plain words. */
export function PrivacyPill() {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', off); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div className="priv-wrap" ref={box}>
      <button type="button" className="priv" aria-expanded={open} aria-controls="priv-pop" onClick={() => setOpen((o) => !o)}>
        <span className="dot" aria-hidden="true" /><span className="hide-s">{t('Stays on your device')}</span><span className="show-s">{t('Stays on device')}</span>
      </button>
      {open && (
        <div className="pop" id="priv-pop" role="dialog" aria-label={t('How your privacy works')}>
          <h2>{t('Your files stay with you')}</h2>
          <p>{t('Your files are processed right here, on your own phone or computer. They are never uploaded to a server, and nobody else ever sees them.')}</p>
        </div>
      )}
    </div>
  )
}
