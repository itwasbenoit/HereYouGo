import { COLOR_STOPS, LOOKS, withLook, type TraceSettings } from '../tools/image-svg/settings.ts'
import { Segmented, Slider } from '../ui/index.ts'
import { Line, Stops } from './Fields.tsx'

const DETAIL = ['Simple', 'Balanced', 'Fine']
const LABEL: Record<string, string> = { bw: 'B & W' }

const three = <T extends string>(label: string, a: [T, string][], value: T, on: (v: T) => void) => (
  <Line label={label}><Segmented small label={label} options={a.map(([value, label]) => ({ value, label }))} value={value} onChange={on} /></Line>
)

/** How the shapes are drawn: the small choices, shown after the sliders and Size. */
export function TraceStyle({ value: t, onChange }: { value: TraceSettings; onChange: (next: TraceSettings, now: boolean) => void }) {
  const set = (patch: Partial<TraceSettings>) => onChange({ ...t, ...patch }, true)
  return (<>
    {t.look === 'bw' && three('Light', [['auto', 'Auto'], ['even', 'Even'], ['uneven', 'Uneven']], t.lighting, (v) => set({ lighting: v }))}
    {three('Corners', [['0', 'Sharp'], ['1', 'Balanced'], ['2', 'Round']], String(t.corners), (v) => set({ corners: +v as TraceSettings['corners'] }))}
    {t.look !== 'bw' && three('Backdrop', [['clear', 'Clear'], ['keep', 'Keep']], t.clear ? 'clear' : 'keep', (v) => set({ clear: v === 'clear' }))}
  </>)
}

/** The controls for turning a picture into an SVG. `onChange(next, now)`: now = something big changed, redo it at once. */
export function TraceFields({ value: t, onChange, onCommit }: { value: TraceSettings; onChange: (next: TraceSettings, now: boolean) => void; onCommit: () => void }) {
  const set = (patch: Partial<TraceSettings>, now = true) => onChange({ ...t, ...patch }, now)
  return (<>
    <Segmented small label="What kind of picture" options={LOOKS.map((l) => ({ value: l.value, label: LABEL[l.value] ?? l.label }))} value={t.look} onChange={(v) => onChange(withLook(t, v), true)} />
    {t.look === 'bw' ? (<>
      <div className="fld"><span className="fld-row"><span>Cut-off <b className="tnum">{t.threshold ? t.threshold : 'Auto'}</b></span>
        <span className="fld-aside">{t.threshold > 0 && <button type="button" className="link solo" onClick={() => { set({ threshold: 0 }); onCommit() }}>Auto</button>}</span></span>
        <Slider value={t.threshold || 128} min={16} max={240} step={1} snap={0} marks={[{ v: 64, label: 'Less ink' }, { v: 128, label: '' }, { v: 192, label: 'More ink' }]} label="Darkness cut-off" valueText={t.threshold ? `${t.threshold} out of 255` : 'Automatic'}
          onChange={(v) => set({ threshold: Math.round(v) }, false)} onCommit={onCommit} />
      </div>
    </>) : (
      <div className="fld"><span className="fld-row"><span>Colours <b className="tnum">{t.colors}</b></span></span>
        <Stops label="Number of colours" stops={COLOR_STOPS} value={t.colors} text={(v) => String(v)} onChange={(v) => set({ colors: v })} />
      </div>
    )}
    <div className="fld"><span className="fld-row"><span>Detail <b className="tnum">{DETAIL[t.detail]}</b></span></span>
      <Stops label="Detail" stops={[0, 1, 2]} value={t.detail} text={(v) => DETAIL[v]} onChange={(v) => set({ detail: v as TraceSettings['detail'] })} />
    </div>
  </>)
}
