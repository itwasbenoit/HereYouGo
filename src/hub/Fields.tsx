import type React from 'react'
import { useId, useState } from 'react'
import { fitSize, type SizeRule } from '../tools/image-convert/size.ts'
import { Slider, type Mark } from '../ui/index.ts'

export const MIN_EDGE = 16, MAX_EDGE = 16000
const px = (n: number) => n.toLocaleString('en-US')

const SIZE_MARKS = [{ v: 0.25, label: '25%' }, { v: 0.5, label: '50%' }, { v: 0.75, label: '75%' }, { v: 1, label: 'Original' }]
export const QUALITY_MARKS = [{ v: 0.25, label: '25' }, { v: 0.5, label: '50' }, { v: 0.75, label: '75' }, { v: 0.92, label: '' }, { v: 1, label: '100' }]

/** Shrink: drag between stops at common sizes and see exactly what you get. `dims` is the picture on screen. */
export function SizeField({ rule, dims, many, onChange, onCommit }: {
  rule: SizeRule; dims?: [number, number]; many: boolean; onChange: (r: Required<SizeRule>) => void; onCommit: () => void
}) {
  const scale = rule.scale ?? 1, edge = rule.maxEdge ?? 0
  const [exact, setExact] = useState(edge > 0)
  const out = dims ? fitSize(dims[0], dims[1], rule) : undefined
  const changed = !!dims && !!out && (out[0] !== dims[0] || out[1] !== dims[1])
    const pct = Math.round(scale * 100)

  return (
    <div className="fld size-fld">
      <span className="fld-row"><span>Size <b className="tnum">{exact ? '' : scale === 1 ? 'Original' : `${pct}%`}</b></span>
        <span className="fld-aside">
          {dims && out && (changed ? <><s>{px(dims[0])} × {px(dims[1])}</s> <b className="tnum">{px(out[0])} × {px(out[1])}</b></> : <span className="tnum">{px(dims[0])} × {px(dims[1])}</span>)}
          <button type="button" className="link solo" onClick={() => { const next = !exact; setExact(next); onChange(next && dims ? { scale: 1, maxEdge: Math.min(1920, Math.max(dims[0], dims[1])) } : { scale: 1, maxEdge: 0 }); onCommit() }}>{exact ? 'Percent' : 'Exact'}</button>
        </span>
      </span>
      {exact ? (
        <label className="fld-inline">
          <input type="number" inputMode="numeric" min={MIN_EDGE} max={MAX_EDGE} value={edge || ''} aria-label="Longest side in pixels"
            onChange={(e) => { const n = Math.round(+e.target.value); if (n >= MIN_EDGE && n <= MAX_EDGE) onChange({ scale: 1, maxEdge: n }) }} onBlur={onCommit} />
          <span>px, longest side</span>
        </label>
      ) : (
        <Slider value={scale} min={0.1} max={1} step={0.01} snap={0.03} marks={SIZE_MARKS} label="Size as a share of the original"
          valueText={scale === 1 ? 'Original size' : `${pct} percent of the original`} onChange={(v) => onChange({ scale: v, maxEdge: 0 })} onCommit={onCommit} />
      )}
      {many && changed && <small>Applies to every file. Sizes shown are for the one on screen.</small>}
    </div>
  )
}

const STOPS = [{ v: 16, label: '16' }, { v: 32, label: '32' }, { v: 64, label: '64' }, { v: 128, label: '128' }, { v: 256, label: '256' }, { v: 0, label: 'All' }]

/** PNG only: use fewer colours to make the file much smaller, like TinyPNG. Stops are spaced evenly, with "All" last. */
export function ColoursField({ value, onChange, onCommit }: { value: number; onChange: (v: number) => void; onCommit: () => void }) {
  const idx = STOPS.findIndex((s) => s.v === value)
  return (
    <div className="fld"><span className="fld-row"><span>Colours <b className="tnum">{value || 'All'}</b></span></span>
      <Slider value={idx < 0 ? 5 : idx} min={0} max={5} step={1}
        marks={STOPS.map((s, i) => ({ v: i, label: s.label }))} label="Number of colours" valueText={value ? `${value} colours` : 'All colours'}
        onChange={(i) => onChange(STOPS[i].v)} onCommit={onCommit} />
    </div>
  )
}

/** A label on the left and a small joined control on the right, one line. */
export function Row({ label, info, children }: { label: string; /** plain words for what this does; shows an "i" next to the label */ info?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className="fld-line plain">
      <span className="row-label">{label}
        {info && <button type="button" className="info-btn" aria-label={`What is ${label.toLowerCase()}?`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>i</button>}
      </span>
      {children}
      {info && open && <p id={id} className="info-text">{info}</p>}
    </div>
  )
}

/** A slider that moves between a short list of values, evenly spaced. */
export function Stops({ label, stops, value, text, onChange }: { label: string; stops: number[]; value: number; text: (v: number) => string; onChange: (v: number) => void }) {
  const at = Math.max(0, stops.reduce((best, s, i) => (Math.abs(s - value) < Math.abs(stops[best] - value) ? i : best), 0))
  return (
    <Slider value={at} min={0} max={stops.length - 1} step={1} marks={stops.map((s, i): Mark => ({ v: i, label: text(s) }))} label={label} valueText={text(stops[at])} onChange={(i) => onChange(stops[i])} />
  )
}
