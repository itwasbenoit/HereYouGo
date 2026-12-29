import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { netStats, subscribeNet } from '../lib/netmeter.ts'

/** The privacy promise in plain words, with the live proof one tap away. */
export function PrivacyPill() {
  const [open, setOpen] = useState(false)
  const s = useSyncExternalStore(subscribeNet, netStats)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div className="priv-wrap" ref={box}>
      <button type="button" className="priv" aria-expanded={open} aria-controls="priv-pop" onClick={() => setOpen((o) => !o)}>
        <span className="dot" aria-hidden="true" /><span>Stays on <span className="hide-s">your </span>device</span>
      </button>
      {open && (
        <div className="pop" id="priv-pop" role="dialog" aria-label="How your privacy works">
          <h2>Your files never leave your device</h2>
          <p>Everything happens inside this page, on your own phone or computer. Your files are not uploaded, not sent to us and not sent to anyone else.</p>
          <p><b>How do we know?</b> This page is only allowed to talk to our own website, and it counts everything it sends out.</p>
          <p>The smart edits (removing a background, making a picture bigger) need a model: a large file that comes from our own website the first time you use one. Nothing about you or your pictures goes with that request. It is then kept on your device, so next time it works without internet.</p>
          <p>To help you find things again, we keep a small list of what you converted, with tiny previews, on your device. We never keep your files. You can delete the list any time under Recent.</p>
          <p>Your browser may say &ldquo;Upload&rdquo; on its file chooser. That is just its word for picking a file. Nothing is sent.</p>
          <p className="proof tnum" aria-live="polite">Sent out so far: <b>{s.uploadedBytes === 0 ? 'nothing (0 bytes)' : `${s.uploadedBytes} bytes`}</b></p>
        </div>
      )}
    </div>
  )
}
