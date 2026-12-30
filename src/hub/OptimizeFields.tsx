import type { OptimizeSettings } from '../tools/image-svg/optimize.ts'
import { Segmented } from '../ui/index.ts'
import { Line, Stops } from './Fields.tsx'
import { t } from '../i18n/index.ts'

/** Make an SVG file smaller without changing how it looks. */
export function OptimizeFields({ value: o, onChange }: { value: OptimizeSettings; onChange: (next: OptimizeSettings) => void }) {
  return (<>
    <div className="fld"><span className="fld-row"><span>{t('Digits')} <b className="tnum">{o.precision}</b></span></span>
      <Stops label={t('Digits kept after the point')} stops={[1, 2, 3, 4]} value={o.precision} text={(v) => String(v)} onChange={(v) => onChange({ ...o, precision: v })} />
    </div>
    <Line label={t('Size')}><Segmented small label={t('Size')} options={[{ value: 'keep', label: t('Keep') }, { value: 'fill', label: t('Fill the box') }]} value={o.responsive ? 'fill' : 'keep'} onChange={(v) => onChange({ ...o, responsive: v === 'fill' })} /></Line>
    <Line label={t('IDs')}><Segmented small label={t('IDs')} options={[{ value: 'shorten', label: t('Shorten') }, { value: 'keep', label: t('Keep') }]} value={o.keepIds ? 'keep' : 'shorten'} onChange={(v) => onChange({ ...o, keepIds: v === 'keep' })} /></Line>
  </>)
}
