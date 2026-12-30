import { COLOR_STOPS, LOOKS, withLook, type TraceSettings } from '../tools/image-svg/settings.ts'
import { Segmented, Slider } from '../ui/index.ts'
import { Line, Stops } from './Fields.tsx'
import { t } from '../i18n/index.ts'

const DETAIL = [t('Simple'), t('Balanced'), t('Fine')]
const LABEL: Record<string, string> = { bw: t('B & W') }

const three = <T extends string>(label: string, a: [T, string][], value: T, on: (v: T) => void) => (
  <Line label={label}><Segmented small label={label} options={a.map(([value, label]) => ({ value, label }))} value={value} onChange={on} /></Line>
)

/** How the shapes are drawn: the small choices, shown after the sliders and Size. */
export function TraceStyle({ value: tr, onChange }: { value: TraceSettings; onChange: (next: TraceSettings, now: boolean) => void }) {
  const set = (patch: Partial<TraceSettings>) => onChange({ ...tr, ...patch }, true)
  return (<>
    {tr.look === 'bw' && three(t('Light'), [['auto', t('Auto')], ['even', t('Even§light')], ['uneven', t('Uneven')]], tr.lighting, (v) => set({ lighting: v }))}
    {three(t('Corners'), [['0', t('Sharp')], ['1', t('Balanced')], ['2', t('Round')]], String(tr.corners), (v) => set({ corners: +v as TraceSettings['corners'] }))}
    {tr.look !== 'bw' && three(t('Backdrop'), [['clear', t('Clear§backdrop')], ['keep', t('Keep')]], tr.clear ? 'clear' : 'keep', (v) => set({ clear: v === 'clear' }))}
  </>)
}

/** The controls for turning a picture into an SVG. `onChange(next, now)`: now = something big changed, redo it at once. */
export function TraceFields({ value: tr, onChange, onCommit }: { value: TraceSettings; onChange: (next: TraceSettings, now: boolean) => void; onCommit: () => void }) {
  const set = (patch: Partial<TraceSettings>, now = true) => onChange({ ...tr, ...patch }, now)
  return (<>
    <Segmented small label={t('What kind of picture')} options={LOOKS.map((l) => ({ value: l.value, label: LABEL[l.value] ?? l.label }))} value={tr.look} onChange={(v) => onChange(withLook(tr, v), true)} />
    {tr.look === 'bw' ? (<>
      <div className="fld"><span className="fld-row"><span>{t('Cut-off')} <b className="tnum">{tr.threshold ? tr.threshold : t('Auto')}</b></span>
        <span className="fld-aside">{tr.threshold > 0 && <button type="button" className="link solo" onClick={() => { set({ threshold: 0 }); onCommit() }}>{t('Auto')}</button>}</span></span>
        <Slider value={tr.threshold || 128} min={16} max={240} step={1} snap={0} marks={[{ v: 64, label: t('Less ink') }, { v: 128, label: '' }, { v: 192, label: t('More ink') }]} label={t('Darkness cut-off')} valueText={tr.threshold ? t('{n} out of 255', { n: tr.threshold }) : t('Automatic')}
          onChange={(v) => set({ threshold: Math.round(v) }, false)} onCommit={onCommit} />
      </div>
    </>) : (
      <div className="fld"><span className="fld-row"><span>{t('Colours')} <b className="tnum">{tr.colors}</b></span></span>
        <Stops label={t('Number of colours')} stops={COLOR_STOPS} value={tr.colors} text={(v) => String(v)} onChange={(v) => set({ colors: v })} />
      </div>
    )}
    <div className="fld"><span className="fld-row"><span>{t('Detail')} <b className="tnum">{DETAIL[tr.detail]}</b></span></span>
      <Stops label={t('Detail')} stops={[0, 1, 2]} value={tr.detail} text={(v) => DETAIL[v]} onChange={(v) => set({ detail: v as TraceSettings['detail'] })} />
    </div>
  </>)
}
