import { useId, useState, type ReactNode } from 'react'
import { ChipDeck } from './ChipDeck.tsx'
import type { Action, Group } from '../lib/planner.ts'

/** The steps, in order: turn it into, adjust, download. */
export function Panel({ title, sub, children }: { title?: string; sub?: string; children: ReactNode }) {
  return (
    <aside className="panel" aria-label="What to do">
      {title && <div className="panel-head"><h2>{title}</h2>{sub && <p>{sub}</p>}</div>}
      {children}
    </aside>
  )
}

/** A quiet labelled block of the panel. Tap its title to fold it away; what is inside keeps its settings. */
export function Step({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(true)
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

export function Choose({ group, chosenLabel, showLabel, onPick, onChange }: { group: Group; chosenLabel?: string; showLabel?: boolean; onPick: (a: Action) => void; onChange: () => void }) {
  if (chosenLabel) {
    return (
      <div className="picked">
        <span className="picked-pill"><b>{chosenLabel}</b></span>
        {showLabel && <span className="muted">{group.label}</span>}
        <button type="button" className="link" onClick={onChange}>Change</button>
      </div>
    )
  }
  return <ChipDeck actions={group.actions} onPick={onPick} compact />
}
