import type { ReactNode } from 'react'

/** The frame every media type shows its file in: a title, a strip of facts, then whatever the tool needs. */
export function StageFrame({ title, aside, stats, children, label = 'Your file' }: { title: string; aside?: ReactNode; stats?: ReactNode; children: ReactNode; label?: string }) {
  return (
    <section className="stage" aria-label={label}>
      <div className="stage-head">
        <div className="stage-title"><h2 title={title}>{title}</h2></div>
        {aside}
      </div>
      {stats}
      {children}
    </section>
  )
}

/** The compact strip of tiles under the title ("PDF · 3 pages · 120 KB"). */
export function Stats({ children, id }: { children: ReactNode; id?: string }) {
  return <dl className="stats" aria-live="polite" key={id}>{children}</dl>
}
export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return <div className="stat"><dt>{label}</dt><dd>{children}</dd></div>
}

export const Icon = ({ d }: { d: string }) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
export const ICONS = {
  left: 'M3 4v6h6M3.5 10A9 9 0 1 1 5 17',
  right: 'M21 4v6h-6M20.5 10A9 9 0 1 0 19 17',
  flip: 'M7 4 3 8l4 4M3 8h13M17 20l4-4-4-4M21 16H8',
  reset: 'M18 6 6 18M6 6l12 12',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  earlier: 'M19 12H5M11 6l-6 6 6 6',
  later: 'M5 12h14M13 6l6 6-6 6',
}

export interface Tool { label: string; /** show only the icon (the label stays as its name for screen readers) */ iconOnly?: boolean; title?: string; icon: keyof typeof ICONS; onClick: () => void; disabled?: boolean }
/** The grouped, labelled tool buttons under a picture (Left, Right, Reset...). */
export function ToolGroup({ tools, label }: { tools: Tool[]; label: string }) {
  return (
    <span className="tool-g" role="group" aria-label={label}>
      {tools.map((t) => <button key={t.label} type="button" className={t.iconOnly ? 'icon-only' : undefined} title={t.title ?? t.label} aria-label={t.iconOnly ? (t.title ?? t.label) : undefined} disabled={t.disabled} onClick={t.onClick}><Icon d={ICONS[t.icon]} />{!t.iconOnly && t.label}</button>)}
    </span>
  )
}
