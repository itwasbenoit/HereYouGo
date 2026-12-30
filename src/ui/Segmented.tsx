import type React from 'react'
export interface SegOption<T extends string> { value: T; label: string; disabled?: boolean; title?: string; badge?: string; /** a colour for this option, e.g. a format's colour */ tone?: string }

/** One row of pills where exactly one is on. */
export function Segmented<T extends string>({ options, value, onChange, label, compact, small }: { options: SegOption<T>[]; value?: T; onChange: (v: T) => void; label: string; /** small, joined pills for toolbars */ compact?: boolean; /** a tighter row of the same chips */ small?: boolean }) {
  return (
    <div className={compact ? 'seg-c' : small ? 'seg-row sm' : 'seg-row'} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} aria-pressed={undefined} disabled={o.disabled} title={o.title} className={o.tone ? 'toned' : undefined} style={o.tone ? ({ '--tone': o.tone } as React.CSSProperties) : undefined} onClick={() => onChange(o.value)}>
          {o.label}{o.badge && <i className="badge">{o.badge}</i>}
        </button>
      ))}
    </div>
  )
}
