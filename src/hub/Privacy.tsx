import { useEffect, useRef, useState } from 'react'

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
        <span className="dot" aria-hidden="true" /><span>Stays on <span className="hide-s">your </span>device</span>
      </button>
      {open && (
        <div className="pop" id="priv-pop" role="dialog" aria-label="How your privacy works">
          <h2>Your files stay with you</h2>
          <p>Your files are processed right here, on your own phone or computer. They are never uploaded to a server, and nobody else ever sees them.</p>
        </div>
      )}
    </div>
  )
}
