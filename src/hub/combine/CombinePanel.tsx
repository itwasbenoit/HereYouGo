import type { Combine } from '../../lib/planner.ts'
import { SECONDS, WIDTHS, differentShape, type PicGifSettings } from '../../tools/image-gif/settings.ts'
import { PAGE_FITS } from '../../tools/pdf/pictures.ts'
import { IconButton, Segmented, Slider, Thumb } from '../../ui/index.ts'
import { FillField, GifLookFields, QUALITY_MARKS, Row, Stops } from '../Fields.tsx'
import { Step } from '../Panel.tsx'
import { useReorder } from '../reorder.ts'
import type { CombineApi } from './useCombine.ts'
import { t } from '../../i18n/index.ts'

export interface OrderEntry { id: string; name: string; thumb?: string; dims?: [number, number] }

/** The pictures in the order they will appear: drag them, or use the arrows. */
function Order({ entries, onMove, onRemove }: { entries: OrderEntry[]; onMove: (from: number, to: number) => void; onRemove: (id: string) => void }) {
  const drag = useReorder(onMove)
  return (
    <ol className="order" aria-label={t('Order of the pictures')}>
      {entries.map((e, i) => (
        <li key={e.id} className={`order-item${drag.over === i ? ' over' : ''}`} {...drag.item(i)}>
          <span className="order-n tnum">{i + 1}</span>
          <Thumb src={e.thumb} size={36} />
          <span className="order-name" title={e.name}>{e.name}</span>
          <span className="order-act">
            {i > 0 && <IconButton label={t('Move {name} earlier', { name: e.name })} onClick={() => onMove(i, i - 1)}>↑</IconButton>}
            {i < entries.length - 1 && <IconButton label={t('Move {name} later', { name: e.name })} onClick={() => onMove(i, i + 1)}>↓</IconButton>}
            <IconButton label={t('Remove {name}', { name: e.name })} onClick={() => onRemove(e.id)}>×</IconButton>
          </span>
        </li>
      ))}
    </ol>
  )
}

const secondsText = (v: number) => `${v} s`

/** The steps of the panel while pictures are going into one PDF or GIF. */
export function CombinePanel({ kind, c, entries, onMove, onRemove }: { kind: Combine; c: CombineApi; entries: OrderEntry[]; onMove: (from: number, to: number) => void; onRemove: (id: string) => void }) {
  const g = c.gif
  const set = (p: Partial<PicGifSettings>) => c.patchGif(p)
  const first = entries[0]?.dims
  return (<>
    {entries.length > 1 && <Step title={t('Order')}><Order entries={entries} onMove={onMove} onRemove={onRemove} /></Step>}
    <Step title={t('Adjust')}>
      <div className="adj roomy">
        {kind === 'pdf' ? (<>
          <div className="fld"><span className="fld-row"><span>{t('Page size')}</span></span>
            <Segmented label={t('Page size')} options={PAGE_FITS} value={c.fit} onChange={c.setFit} /></div>
          <div className="fld"><span className="fld-row"><span>{t('Quality')} <b className="tnum">{Math.round(c.quality * 100)}%</b></span></span>
            <Slider value={c.quality} min={0.1} max={1} step={0.01} snap={0.02} marks={QUALITY_MARKS} label={t('Quality')} valueText={t('{n} percent', { n: Math.round(c.quality * 100) })} onChange={c.setQuality} /></div>
        </>) : (<>
          <div className="fld"><span className="fld-row"><span>{t('Each picture stays')} <b className="tnum">{t('{n} s', { n: g.seconds })}</b></span><span className="fld-aside tnum">{t('{n} s in all', { n: (entries.length * g.seconds).toFixed(1).replace(/\.0$/, '') })}</span></span>
            <Stops label={t('Seconds per picture')} stops={SECONDS} value={g.seconds} text={secondsText} onChange={(v) => set({ seconds: v })} /></div>
          <div className="fld"><span className="fld-row"><span>{t('Width')} <b className="tnum">{t('{n} px', { n: g.width })}</b></span></span>
            <Stops label={t('Width in pixels')} stops={WIDTHS} value={g.width} text={String} onChange={(v) => set({ width: v })} /></div>
          <Row label={t('Pictures fill the frame')} info={t('The first picture sets the shape of the GIF. Other shapes either stay whole with bars around them, or fill the frame and lose a little at the edges.')}>
            <Segmented compact label={t('Fit')} options={[{ value: 'contain', label: t('Keep whole') }, { value: 'cover', label: t('Fill') }]} value={g.fit} onChange={(v) => set({ fit: v })} />
          </Row>
          {g.fit === 'contain' && <FillField label={t('Bars and see-through areas')} value={g.background} onChange={(v) => set({ background: v })} />}
          <GifLookFields colors={g.colors} detail={g.detail} dither={g.dither} onChange={set} />
          <Row label={t('Repeat')}>
            <Segmented compact label={t('Repeat')} options={[{ value: 'loop', label: t('Forever') }, { value: 'once', label: t('Once') }]} value={g.loop ? 'loop' : 'once'} onChange={(v) => set({ loop: v === 'loop' })} />
          </Row>
          {first && differentShape(entries.map((e) => e.dims ?? first)) && <p className="warn-note">{t('These pictures are not all the same shape. The first one sets the frame.')}</p>}
        </>)}
      </div>
    </Step>
  </>)
}
