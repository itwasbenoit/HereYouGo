import { useId, useState, type ReactNode } from 'react'
import { t } from '../i18n/index.ts'

/** The steps, in order: turn it into, adjust, download. */
export function Panel({ title, sub, children }: { title?: string; sub?: string; children: ReactNode }) {
  return (
    <aside className="panel" aria-label={t('What to do')}>
      {title && <div className="panel-head"><h2>{title}</h2>{sub && <p>{sub}</p>}</div>}
      {children}
    </aside>
  )
}

/** A quiet labelled block of the panel. Tap its title to fold it away; what is inside keeps its settings. */
export function Step({ title, hint, children, defaultOpen = true }: { title: string; hint?: ReactNode; children: ReactNode; /** false: folded until tapped (what most people never need) */ defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  if (!title) return <section className="step" aria-label={title}>{hint && <div className="step-h"><span className="step-hint">{hint}</span></div>}{children}</section>
  return (
    <section className={`step${open ? '' : ' folded'}`} aria-label={title}>
      <div className="step-h">
        <h3><button type="button" className="step-t" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m2 3.5 3 3 3-3" /></svg>{title}
        </button></h3>
        {hint && <span className="step-hint">{hint}</span>}
      </div>
      <div id={id} className="step-body" hidden={!open}>{children}</div>
    </section>
  )
}
