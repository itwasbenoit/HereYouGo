import { ToolGroup } from '../ui/Stage.tsx'
import type React from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { addTurn, isEdited, turnCrop, turnedSize, type Crop, type Edit, type Turn } from '../tools/image-convert/edit.ts'
import { fitRatio, handleOffset, moveBox, resizeBox, scaleBox, type Box, type Handle } from './cropMath.ts'
import { Segmented } from '../ui/index.ts'
import { t, num } from '../i18n/index.ts'

type Preset = 'free' | 'original' | '1:1' | '4:3' | '3:2' | '16:9'
const PRESETS: { value: Preset; label: string; r?: number }[] = [
  { value: 'free', label: t('Free') }, { value: 'original', label: t('Original') }, { value: '1:1', label: '1:1', r: 1 },
  { value: '4:3', label: '4:3', r: 4 / 3 }, { value: '3:2', label: '3:2', r: 3 / 2 }, { value: '16:9', label: '16:9', r: 16 / 9 },
]
const HANDLES: Exclude<Handle, 'move'>[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const px = (n: number) => num(Math.round(n))

const toBox = (c: Crop | undefined, W: number, H: number): Box => (c ? { x: c.x * W, y: c.y * H, w: c.w * W, h: c.h * H } : { x: 0, y: 0, w: W, h: H })
const toCrop = (b: Box, W: number, H: number): Crop => ({ x: b.x / W, y: b.y / H, w: b.w / W, h: b.h / H })

/**
 * Crop and rotate, always on. Works on the picture's real pixels, so what you read is what you get.
 * Drag the box or its handles. Tap a shape to lock the ratio. Arrow keys nudge, + and - resize.
 * Changes are passed on once the box has been still for a moment, never while it is being dragged.
 */
export function Cropper({ src, media, width, height, edit, busy, busyText, onChange }: {
  src?: string; /** something else to crop, e.g. a playing video. It gets the style that turns it. */ media?: (style: React.CSSProperties) => React.ReactNode; width: number; height: number; edit?: Edit; busy?: boolean; /** what is going on, when it is more than converting */ busyText?: string; onChange: (e: Edit | undefined) => void
}) {
  const [turn, setTurn] = useState<Turn>(edit?.rotate ?? 0)
  const [W, H] = turnedSize(width, height, turn)
  const [crop, setCrop] = useState<Crop | undefined>(edit?.crop)
  const [preset, setPreset] = useState<Preset>('free')
  const [portrait, setPortrait] = useState(false)
  const [active, setActive] = useState(false)
  // Playing video on a phone: crop handles over it would hide what you are about to cut, so they wait behind one button.
  const [open, setOpen] = useState(!media || !matchMedia('(pointer: coarse)').matches || !!edit?.crop || !!edit?.rotate)
  const stage = useRef<HTMLDivElement>(null)
  const boxEl = useRef<HTMLDivElement>(null)
  const drag = useRef<{ h: Handle; start: Box; at: [number, number]; off: [number, number] } | null>(null)

  const box = useMemo(() => toBox(crop, W, H), [crop, W, H])
  const ratio = useMemo(() => {
    if (preset === 'free') return null
    if (preset === 'original') return W / H
    const r = PRESETS.find((p) => p.value === preset)!.r!
    return portrait ? 1 / r : r
  }, [preset, portrait, W, H])
  const setBox = (b: Box) => setCrop(toCrop(b, W, H))

  // Tell the page what the edit is, once it settles. Not while dragging, and not for the state we started with.
  const sent = useRef(JSON.stringify(edit ?? null))
  const onChangeRef = useRef(onChange); onChangeRef.current = onChange
  useEffect(() => {
    if (active) return
    const next: Edit = { rotate: turn, crop }
    const value = isEdited(next) ? next : undefined
    const key = JSON.stringify(value ?? null)
    if (key === sent.current) return
    const timer = window.setTimeout(() => { sent.current = key; onChangeRef.current(value) }, 350)
    return () => window.clearTimeout(timer)
  }, [turn, crop, active])

  const point = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = stage.current!.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]
  }
  const begin = (h: Handle) => (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    const at = point(e)
    drag.current = { h, start: box, at, off: h === 'move' ? [0, 0] : handleOffset(box, h, at[0], at[1]) }
    setActive(true)
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return
    const [x, y] = point(e)
    setBox(d.h === 'move' ? moveBox(d.start, x - d.at[0], y - d.at[1], W, H) : resizeBox(d.start, d.h, x + d.off[0], y + d.off[1], W, H, ratio))
  }
  const end = () => { drag.current = null; setActive(false) }

  const choose = (p: Preset) => {
    setPreset(p)
    if (p === 'free') return
    const r = p === 'original' ? W / H : PRESETS.find((x) => x.value === p)!.r!
    const o = p === 'original' ? r : portrait ? 1 / r : r
    setBox(fitRatio(box, o))
  }
  const swap = () => { const next = !portrait; setPortrait(next); if (ratio) setBox(fitRatio(box, 1 / ratio)) }
  const rotate = (by: 90 | -90) => {
    if (crop) setCrop(turnCrop(crop, by))
    setTurn((t) => addTurn(t, by))
    if (preset !== 'free' && preset !== 'original' && preset !== '1:1') setPortrait((p) => !p) // a turned box swaps its ratio
  }
  const reset = () => { setCrop(undefined); setPreset('free'); setTurn(0) }

  const keys = (e: React.KeyboardEvent) => {
    const step = Math.max(1, Math.round(Math.max(W, H) / 200)) * (e.shiftKey ? 10 : 1)
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    if (arrows[e.key]) { e.preventDefault(); setBox(moveBox(box, arrows[e.key][0], arrows[e.key][1], W, H)) }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); setBox(scaleBox(box, 1.05, W, H)) }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); setBox(scaleBox(box, 0.95, W, H)) }
  }

  // The picture is shown unturned and turned with CSS, so one preview serves every rotation.
  const turned = turn === 90 || turn === 270
  const A = W / H
  const imgStyle: React.CSSProperties = turned
    ? { width: `${(100 / A)}%`, height: `${100 * A}%`, transform: `translate(-50%,-50%) rotate(${turn}deg)` }
    : { width: '100%', height: '100%', transform: `translate(-50%,-50%) rotate(${turn}deg)` }
  const pct = (v: number, of: number) => `${(v / of) * 100}%`
  const canSwap = preset !== 'free' && preset !== 'original' && preset !== '1:1'

  return (
    <div className="cropper">
      <div className="crop-wrap">
        <div ref={stage} className="crop-stage" style={{ aspectRatio: String(A), width: `min(100%, calc(min(48vh, 460px) * ${A}))` }}>
          {media ? media(imgStyle) : <img src={src} alt="" draggable={false} style={imgStyle} />}
          {open && <div ref={boxEl} className={`crop-box${active ? ' on' : ''}`} tabIndex={0} role="group" aria-label={t('Crop area, {w} by {h} pixels. Arrow keys move it, plus and minus resize it.', { w: px(box.w), h: px(box.h) })}
            style={{ left: pct(box.x, W), top: pct(box.y, H), width: pct(box.w, W), height: pct(box.h, H), touchAction: crop ? 'none' : 'pan-y' /* uncropped: a swipe over the picture scrolls the page, only the handles grab */ }}
            onPointerDown={begin('move')} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={keys}>
            <i className="g g1" /><i className="g g2" /><i className="g g3" /><i className="g g4" />
            {HANDLES.map((h) => <span key={h} className={`crop-h ${h}`} onPointerDown={begin(h)} onPointerMove={move} onPointerUp={end} onPointerCancel={end}><i /></span>)}
            <span className="crop-size tnum">{px(box.w)} × {px(box.h)}</span>
          </div>}
        </div>
        {busy && <div className="canvas-busy" role="status"><span className="spin" aria-hidden="true" />{busyText ?? t('Converting…')}</div>}
      </div>

      {!open ? <button type="button" className="btn-line crop-open" onClick={() => setOpen(true)}>{t('Crop or turn')}</button> : <div className="crop-tools">
        <Segmented compact label={t('Shape')} options={PRESETS.map((p) => ({ value: p.value, label: p.label }))} value={preset} onChange={choose} />
        <ToolGroup label={t('Turn and reset')} tools={[
          { label: t('Left'), title: t('Turn left'), icon: 'left', onClick: () => rotate(-90) },
          { label: t('Right'), title: t('Turn right'), icon: 'right', onClick: () => rotate(90) },
          { label: t('Flip'), title: t('Landscape or portrait'), icon: 'flip', disabled: !canSwap, onClick: swap },
          { label: t('Reset'), title: t('Undo all changes'), icon: 'reset', disabled: !crop && turn === 0, onClick: reset },
        ]} />
      </div>}
    </div>
  )
}
