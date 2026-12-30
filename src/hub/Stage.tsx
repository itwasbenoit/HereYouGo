import type { ReactNode } from 'react'
import { formatName } from '../lib/kinds.ts'
import { formatGps, type FileMeta } from '../lib/metadata.ts'
import type { Preview } from './preview.ts'
import { Cropper } from './Cropper.tsx'
import { type Edit } from '../tools/image-convert/edit.ts'
import { Facts, SizeChange, type Fact } from '../ui/index.ts'
import { Stat, Stats, StageFrame } from '../ui/Stage.tsx'
import { FileBar, type FileBarProps } from './FileBar.tsx'
import { t } from '../i18n/index.ts'

export interface StageItem {
  id: string; name: string; size: number; meta?: FileMeta
  preview?: Preview | null
  out?: { url: string; name: string; w: number; h: number; size: number; same?: boolean }
  status: 'idle' | 'working' | 'done' | 'error'
  /** the picture's own size as it looks on screen (turned the right way up) */
  dims?: [number, number]
  edit?: Edit
  to?: string
  /** what is going on, when it is more than converting: "Cutting out…" */
  busy?: string
  /** the result has see-through parts (a removed background) */
  transparent?: boolean
  /** a short extra line after the size, e.g. "3 pages" */
  note?: string
}

const touchFirst = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
const kindWord = (m?: FileMeta) => (m ? formatName(m.kind.format) : '')

/** The file itself, big. This is what the person came with, so it is the first thing they see. */
export function Stage({ item, view, onView, onEdit, bar, combined }: {
  item: StageItem; /** pictures going into one PDF or GIF: what the Result view shows instead of this picture */ combined?: { name: string; stats: ReactNode; node: ReactNode | null; busy?: boolean }; view: 'new' | 'original'; onView: (v: 'new' | 'original') => void; onEdit: (e: Edit | undefined) => void; /** the other files, add and remove: see FileBar */ bar: Pick<FileBarProps, 'items' | 'selected' | 'onSelect' | 'onRemove' | 'onAdd' | 'extra'>
}) {
  const m = item.meta
  const out = item.out
  // The facts describe what is on screen: the original while editing, and what changed once you look at the result.
  const showCombined = !!combined?.node && view === 'new'
  const showResult = !combined && !!out && !out.same && view === 'new'
  const src = showResult ? out!.url : item.preview?.url
  const origDims = m?.width && m?.height ? [m.width, m.height] : item.preview ? [item.preview.width, item.preview.height] : undefined

  // The stats strip always describes the picture you are looking at, and says what changed.
  const dims: [number, number] | undefined = showResult ? (out!.w ? [out!.w, out!.h] : origDims as [number, number] | undefined) : (origDims as [number, number] | undefined)
  const resized = showResult && dims && origDims && (dims[0] !== origDims[0] || dims[1] !== origDims[1])

  // Extra details: only what the headline does not already say.
  const canCrop = !!item.dims && !!item.preview?.url && m?.kind.family === 'image'
  const extra: [string, string | undefined][] = [
    [t('Taken'), m?.taken],
    [t('Camera'), [m?.make, m?.model].filter(Boolean).join(' ') || undefined],
    [t('Location'), m?.gps ? formatGps(m.gps) : undefined],
    [t('Colours'), m?.colorProfile],
  ]
  const facts: Fact[] = extra.flatMap(([label, value]) => (value ? [{ label, value }] : []))

  // The switch is there whenever there is something to switch between: a result, or a picture that can be cropped.
  const views = [
    <button key="o" type="button" aria-pressed={view === 'original'} onClick={() => onView('original')}>{t('Edit')}</button>,
    <button key="n" type="button" aria-pressed={view === 'new'} onClick={() => onView('new')}>{t('Result')}</button>,
  ]
  const aside = combined?.node || (!combined && ((out && !out.same) || (touchFirst && canCrop))) ? (
    <div className="seg" role="group" aria-label={t('View')}>{touchFirst ? views.reverse() : views}</div>
  ) : undefined
  const stats = (
    <Stats id={showResult ? 'new' : 'old'}>
      {m && <Stat label={t('Type')}><b>{showResult ? `${kindWord(m)} → ${out!.name.split('.').pop()!.toUpperCase().replace('JPEG', 'JPG')}` : kindWord(m)}</b></Stat>}
      {dims && <Stat label={t('Dimensions')}><b>{dims[0]} × {dims[1]}</b>{resized && origDims && <small>{t('was {w} × {h}', { w: origDims[0], h: origDims[1] })}</small>}</Stat>}
      <Stat label={t('File size')}><SizeChange before={showResult ? out!.size : item.size} /></Stat>
    </Stats>
  )

  return (
    <StageFrame top={<FileBar {...bar} title={showCombined ? combined!.name : showResult ? out!.name : item.name} stats={showCombined ? combined!.stats : stats} aside={aside} />}>
      {showCombined ? combined!.node : canCrop && !showResult && view === 'original' ? (
        <Cropper key={item.id} src={item.preview!.url} width={item.dims![0]} height={item.dims![1]} edit={item.edit} busy={item.status === 'working'} busyText={item.busy} onChange={onEdit} />
      ) : (
        <div className={`canvas${m?.alpha || (showResult && item.transparent) ? ' checker' : ''}`}>
          {src ? <img src={src} alt={showResult ? t('Converted {name}', { name: out!.name }) : t('Preview of {name}', { name: item.name })} />
            : item.preview === null || (m && m.kind.family !== 'image')
              ? <div className="nopreview"><b>{kindWord(m) || t('File')}</b><span>{t('No preview for this kind of file')}</span></div>
              : <div className="loading" role="status"><span className="spin" aria-hidden="true" />{t('Opening your photo…')}</div>}
          {item.status === 'working' && <div className="canvas-busy" role="status"><span className="spin" aria-hidden="true" />{item.busy ?? t('Converting…')}</div>}
        </div>
      )}

      {!showCombined && <Facts items={facts} label={t('About this photo')} />}
    </StageFrame>
  )
}
