import type React from 'react'
import { useRef, useState } from 'react'
import { moveBoth, moveEnd, type Limits, type Range } from './rangeMath.ts'
import { t } from '../i18n/index.ts'

const THUMB = 22

/**
 * One track, two handles: the part between them is what you keep. Drag a handle, drag the bar to slide the whole part,
 * or use the arrow keys on a focused handle (Shift for bigger steps).
 */
export function RangeSlider({ value, limits, step = 0.1, labels, text, onChange }: {
  value: Range; limits: Limits; step?: number
  /** what to print under the two ends of the track */
  labels: [string, string]
  /** spoken form of a position, e.g. "1 minute 2 seconds" */
  text: (v: number) => string
  onChange: (r: Range) => void
}) {
  const track = useRef<HTMLDivElement>(null)
  const drag = useRef<{ what: 'start' | 'end' | 'both'; from: number; r: Range } | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const span = limits.max - limits.min || 1
  const at = (v: number) => (v - limits.min) / span
  // a handle's centre sits half a thumb in from the end of the track, like the plain slider
  const left = (v: number) => `calc(${at(v) * 100}% + ${(0.5 - at(v)) * THUMB}px)`

  const valueAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect()
    const usable = r.width - THUMB
    return limits.min + (Math.min(1, Math.max(0, (clientX - r.left - THUMB / 2) / usable))) * span
  }
  const begin = (what: 'start' | 'end' | 'both') => (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    drag.current = { what, from: valueAt(e.clientX), r: value }
    setActive(what)
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return
    const v = valueAt(e.clientX)
    onChange(d.what === 'both' ? moveBoth(d.r, v - d.from, limits, step) : moveEnd(value, d.what, v, limits, step))
  }
  const end = () => { drag.current = null; setActive(null) }
  const keys = (which: 'start' | 'end') => (e: React.KeyboardEvent) => {
    const big = step * (e.shiftKey ? 10 : 1)
    const by = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -big : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? big : 0
    if (!by) return
    e.preventDefault()
    onChange(moveEnd(value, which, value[which] + by, limits, step))
  }
  const handle = (which: 'start' | 'end') => (
    <span role="slider" tabIndex={0} className={`range-h${active === which ? ' on' : ''}`} style={{ left: left(value[which]) }}
      aria-label={which === 'start' ? t('Where the GIF starts') : t('Where the GIF ends')} aria-valuemin={limits.min} aria-valuemax={limits.max} aria-valuenow={value[which]} aria-valuetext={text(value[which])}
      onPointerDown={begin(which)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={keys(which)} />
  )
  return (
    <div className="range" style={{ '--thumb': `${THUMB}px` } as React.CSSProperties}>
      <div ref={track} className="range-track">
        <span className="range-fill" style={{ left: left(value.start), right: `calc(100% - ${left(value.end)})` }} onPointerDown={begin('both')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
        {handle('start')}{handle('end')}
      </div>
      <div className="range-ends"><span>{labels[0]}</span><span>{labels[1]}</span></div>
    </div>
  )
}
