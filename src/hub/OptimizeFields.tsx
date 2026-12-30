import type { OptimizeSettings } from '../tools/image-svg/optimize.ts'
import { Segmented } from '../ui/index.ts'
import { Line, Stops } from './Fields.tsx'

/** Make an SVG file smaller without changing how it looks. */
export function OptimizeFields({ value: o, onChange }: { value: OptimizeSettings; onChange: (next: OptimizeSettings) => void }) {
  return (<>
    <div className="fld"><span className="fld-row"><span>Digits <b className="tnum">{o.precision}</b></span></span>
      <Stops label="Digits kept after the point" stops={[1, 2, 3, 4]} value={o.precision} text={(v) => String(v)} onChange={(v) => onChange({ ...o, precision: v })} />
    </div>
    <Line label="Size"><Segmented small label="Size" options={[{ value: 'keep', label: 'Keep' }, { value: 'fill', label: 'Fill the box' }]} value={o.responsive ? 'fill' : 'keep'} onChange={(v) => onChange({ ...o, responsive: v === 'fill' })} /></Line>
    <Line label="IDs"><Segmented small label="IDs" options={[{ value: 'shorten', label: 'Shorten' }, { value: 'keep', label: 'Keep' }]} value={o.keepIds ? 'keep' : 'shorten'} onChange={(v) => onChange({ ...o, keepIds: v === 'keep' })} /></Line>
  </>)
}
