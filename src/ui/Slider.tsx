import type React from 'react'
export interface Mark { v: number; label: string }
const THUMB = 22

/** A slider with labelled stops. Dragging sticks to a stop when close to it, and the labels can be clicked. */
export function Slider({ value, min, max, step, marks, snap = 0, label, valueText, onChange, onCommit }: {
  value: number; min: number; max: number; step: number; marks: Mark[]; snap?: number
  label: string; valueText?: string; onChange: (v: number) => void; onCommit?: () => void
}) {
  const at = (v: number) => (v - min) / (max - min)
  const stick = (v: number) => marks.find((m) => Math.abs(m.v - v) <= snap)?.v ?? v
  // The thumb has a width, so a mark at 0% or 100% sits half a thumb in from the edge.
  const left = (v: number) => `calc(${at(v) * 100}% + ${(0.5 - at(v)) * THUMB}px)`
  return (
    <div className="slider" style={{ '--thumb': `${THUMB}px` } as React.CSSProperties}>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} aria-valuetext={valueText}
        onChange={(e) => onChange(stick(+e.target.value))} onPointerUp={onCommit} onKeyUp={onCommit} onBlur={onCommit} />
      <div className="slider-marks">
        {marks.map((m) => (
          <button key={m.v} type="button" tabIndex={-1} className={Math.abs(m.v - value) < step / 2 ? 'on' : ''} style={{ left: left(m.v) }}
            onClick={() => { onChange(m.v); onCommit?.() }}><i aria-hidden="true" />{m.label || "\u00a0"}</button>
        ))}
      </div>
    </div>
  )
}
