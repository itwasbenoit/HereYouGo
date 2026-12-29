import type { ReactNode } from 'react'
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

/** A quiet labelled block of the panel. */
export function Step({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="step" aria-label={title}>
      {(title || hint) && <div className="step-h"><h3>{title}</h3>{hint && <span className="step-hint">{hint}</span>}</div>}
      {children}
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
