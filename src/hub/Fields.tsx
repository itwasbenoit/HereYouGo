import type React from 'react'
import { useId, useState } from 'react'
import { fitSize, scaleToTrack, trackToScale, type SizeRule } from '../tools/image-convert/size.ts'
import { COLOR_STOPS, type Detail } from '../tools/video-gif/settings.ts'
import { Segmented, Slider, type Mark } from '../ui/index.ts'
import { t, num } from '../i18n/index.ts'

export const MIN_EDGE = 16, MAX_EDGE = 16000
const px = (n: number) => num(n)

const SIZE_MARKS: Mark[] = [0.25, 0.5, 0.75, 1].map((s) => ({ v: scaleToTrack(s), label: s === 1 ? t('Original') : `${s * 100}%` }))
const BIG_MARKS: Mark[] = [2, 4].map((s) => ({ v: scaleToTrack(s), label: `${s}×` }))
export const QUALITY_MARKS = [{ v: 0.25, label: '25' }, { v: 0.5, label: '50' }, { v: 0.75, label: '75' }, { v: 0.92, label: '' }, { v: 1, label: '100' }]

/** Shrink: drag between stops at common sizes and see exactly what you get. `dims` is the picture on screen. */
export function SizeField({ rule, dims, many, onChange, onCommit, max = 1 }: {
  rule: SizeRule; dims?: [number, number]; many: boolean; onChange: (r: Required<SizeRule>) => void; onCommit: () => void
  /** the biggest this picture can be made (1 = no bigger: past "Original" is where AI makes a picture bigger) */
  max?: number
}) {
  const scale = rule.scale ?? 1, edge = rule.maxEdge ?? 0
  const [exact, setExact] = useState(edge > 0)
  const out = dims ? fitSize(dims[0], dims[1], rule, true) : undefined
  const changed = !!dims && !!out && (out[0] !== dims[0] || out[1] !== dims[1])
  const pct = Math.round(scale * 100)

  return (
    <div className="fld size-fld">
      <span className="fld-row"><span>{t('Size')} <b className="tnum">{exact ? '' : scale === 1 ? t('Original') : `${pct}%`}</b></span>
        <span className="fld-aside">
          {dims && out && (changed ? <><s>{px(dims[0])} × {px(dims[1])}</s> <b className="tnum">{px(out[0])} × {px(out[1])}</b></> : <span className="tnum">{px(dims[0])} × {px(dims[1])}</span>)}
          <button type="button" className="link solo" onClick={() => { const next = !exact; setExact(next); onChange(next && dims ? { scale: 1, maxEdge: Math.min(1920, Math.max(dims[0], dims[1])) } : { scale: 1, maxEdge: 0 }); onCommit() }}>{exact ? t('Percent') : t('Exact')}</button>
        </span>
      </span>
      {exact ? (
        <label className="fld-inline">
          <input type="number" inputMode="numeric" min={MIN_EDGE} max={MAX_EDGE} value={edge || ''} aria-label={t('Longest side in pixels')}
            onChange={(e) => { const n = Math.round(+e.target.value); if (n >= MIN_EDGE && n <= MAX_EDGE) onChange({ scale: 1, maxEdge: n }) }} onBlur={onCommit} />
          <span>{t('px, longest side')}</span>
        </label>
      ) : (
        <>
          <Slider value={scaleToTrack(Math.min(scale, max))} min={0} max={scaleToTrack(max)} step={0.005} snap={0.03} marks={[...SIZE_MARKS, ...BIG_MARKS.filter((m) => m.v <= scaleToTrack(max) + 1e-9)]} label={t('Size as a share of the original')}
            valueText={scale === 1 ? t('Original size') : scale > 1 ? t('{n} percent of the original, made bigger', { n: pct }) : t('{n} percent of the original', { n: pct })}
            onChange={(u) => { const k = trackToScale(u); onChange({ scale: Math.abs(k - 1) < 0.02 ? 1 : Math.round(k * 100) / 100, maxEdge: 0 }) }} onCommit={onCommit} />
        </>
      )}
      {many && changed && <small>{t('Applies to every file. Sizes shown are for the one on screen.')}</small>}
    </div>
  )
}

const STOPS = [{ v: 16, label: '16' }, { v: 32, label: '32' }, { v: 64, label: '64' }, { v: 128, label: '128' }, { v: 256, label: '256' }, { v: 0, label: t('All') }]

/** PNG only: use fewer colours to make the file much smaller, like TinyPNG. Stops are spaced evenly, with "All" last. */
export function ColoursField({ value, onChange, onCommit }: { value: number; onChange: (v: number) => void; onCommit: () => void }) {
  const idx = STOPS.findIndex((s) => s.v === value)
  return (
    <div className="fld"><span className="fld-row"><span>{t('Colours')} <b className="tnum">{value || t('All')}</b></span></span>
      <Slider value={idx < 0 ? 5 : idx} min={0} max={5} step={1}
        marks={STOPS.map((s, i) => ({ v: i, label: s.label }))} label={t('Number of colours')} valueText={value ? t('{n} colours', { n: value }) : t('All colours')}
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
        {info && <button type="button" className="info-btn" aria-label={t('What is {thing}?', { thing: label.toLowerCase() })} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>i</button>}
      </span>
      {children}
      {info && open && <p id={id} className="info-text">{info}</p>}
    </div>
  )
}

/** One compact line: a short label in a fixed column, the control filling the rest. Lines stack so labels and chips line up. */
export function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="fld-grid"><span className="fld-lab">{label}</span>{children}</div>
}

/** A slider that moves between a short list of values, evenly spaced. */
export function Stops({ label, stops, value, text, onChange }: { label: string; stops: number[]; value: number; text: (v: number) => string; onChange: (v: number) => void }) {
  const at = Math.max(0, stops.reduce((best, s, i) => (Math.abs(s - value) < Math.abs(stops[best] - value) ? i : best), 0))
  return (
    <Slider value={at} min={0} max={stops.length - 1} step={1} marks={stops.map((s, i): Mark => ({ v: i, label: text(s) }))} label={label} valueText={text(stops[at])} onChange={(i) => onChange(stops[i])} />
  )
}

/** The look of a GIF, the same for video and for pictures: how many colours, how much flicker to ignore, dither. */
export function GifLookFields({ colors, detail, dither, onChange }: { colors: number; detail: Detail; dither: boolean; onChange: (patch: { colors?: number; detail?: Detail; dither?: boolean }) => void }) {
  return (<>
    <div className="fld"><span className="fld-row"><span>{t('Colours')} <b className="tnum">{colors}</b></span></span>
      <Stops label={t('Number of colours')} stops={COLOR_STOPS} value={colors} text={(v) => String(v)} onChange={(v) => onChange({ colors: v })} />
    </div>
    <Row label={t('Reduce flicker')} info={t('Pictures have tiny colour changes from one frame to the next that you can barely see, but they make the GIF bigger. Higher settings ignore more of them: a smaller file that is a little less exact.')}>
      <Segmented compact label={t('Reduce flicker')} options={[{ value: 'full' as Detail, label: t('Off') }, { value: 'balanced' as Detail, label: t('Low') }, { value: 'small' as Detail, label: t('High') }]} value={detail} onChange={(v) => onChange({ detail: v })} />
    </Row>
    <Row label={t('Dither')} info={t('A GIF can only use 256 colours. Dither mixes tiny dots of nearby colours so skies, skin and other gradients look smooth instead of banded. Turn it off for cartoons and screenshots to save a little space.')}>
      <Segmented compact label={t('Dither')} options={[{ value: 'on', label: t('On') }, { value: 'off', label: t('Off') }]} value={dither ? 'on' : 'off'} onChange={(v) => onChange({ dither: v === 'on' })} />
    </Row>
  </>)
}

/** The colour painted under see-through areas (JPG and bars in a GIF have no see-through). */
export function FillField({ label = t('Fill see-through areas'), value, onChange, onCommit }: { label?: string; value: string; onChange: (hex: string) => void; onCommit?: () => void }) {
  return (
    <label className="fld-line"><span>{label}</span>
      <span className="swatch"><span className="tnum">{value.toUpperCase()}</span>
        <input type="color" aria-label={t('{label}: colour', { label })} value={value} onChange={(e) => onChange(e.target.value)} onBlur={onCommit} />
      </span>
    </label>
  )
}
