import { formatName } from '../lib/kinds.ts'
import { formatGps, type FileMeta } from '../lib/metadata.ts'
import type { Preview } from './preview.ts'
import { Cropper } from './Cropper.tsx'
import { type Edit } from '../tools/image-convert/edit.ts'
import { Facts, FormatPill, SizeChange, type Fact } from '../ui/index.ts'

export interface StageItem {
  id: string; name: string; size: number; meta?: FileMeta
  preview?: Preview | null
  out?: { url: string; name: string; w: number; h: number; size: number; same?: boolean }
  status: 'idle' | 'working' | 'done' | 'error'
  /** the picture's own size as it looks on screen (turned the right way up) */
  dims?: [number, number]
  edit?: Edit
  to?: string
}

const kindWord = (m?: FileMeta) => (m ? formatName(m.kind.format) : '')
const mp = (w: number, h: number) => `${((w * h) / 1e6).toFixed(1)} MP`

/** The file itself, big. This is what the person came with, so it is the first thing they see. */
export function Stage({ item, view, onView, onEdit }: {
  item: StageItem; view: 'new' | 'original'; onView: (v: 'new' | 'original') => void; onEdit: (e: Edit | undefined) => void
}) {
  const m = item.meta
  const out = item.out
  // The stats and details always describe the result once there is one. The picture is either the editor or the result.
  const showNew = !!out && !out.same
  const showResult = !!out && !out.same && view === 'new'
  const src = showResult ? out!.url : item.preview?.url
  const origDims = m?.width && m?.height ? [m.width, m.height] : item.preview ? [item.preview.width, item.preview.height] : undefined

  // The stats strip always describes the picture you are looking at, and says what changed.
  const origFmt = kindWord(m)
  const fmt = showNew ? (item.to ?? '') : origFmt
  const dims: [number, number] | undefined = showNew ? (out!.w ? [out!.w, out!.h] : origDims as [number, number] | undefined) : (origDims as [number, number] | undefined)
  const resized = showNew && dims && origDims && (dims[0] !== origDims[0] || dims[1] !== origDims[1])
  const bytes = showNew ? out!.size : item.size

  // Extra details: only what the headline does not already say.
  const canCrop = !!item.dims && !!item.preview?.url && m?.kind.family === 'image'
  const extra: [string, string | undefined][] = [
    ['Taken', m?.taken],
    ['Camera', [m?.make, m?.model].filter(Boolean).join(' ') || undefined],
    ['Location', m?.gps ? formatGps(m.gps) : undefined],
    ['Colours', m?.colorProfile],
    ['See-through', m?.alpha ? 'Yes' : undefined],
    ['Animated', m?.animated ? 'Yes' : undefined],
    ['Needs turning upright', m?.rotated ? 'Yes' : undefined],
  ]
  const facts: Fact[] = extra.flatMap(([label, value]) => (value ? [{ label, value }] : []))

  return (
    <section className="stage" aria-label="Your file">
      <div className="stage-head">
        <div className="stage-title">
          <h2 title={out ? out.name : item.name}>{out ? out.name : item.name}</h2>
        </div>
        {out && !out.same && (
          <div className="seg" role="group" aria-label="View">
            <button type="button" aria-pressed={view === 'original'} onClick={() => onView('original')}>Edit</button>
            <button type="button" aria-pressed={view === 'new'} onClick={() => onView('new')}>Result</button>
          </div>
        )}
      </div>

      <dl className="stats" aria-live="polite" key={showNew ? 'new' : 'old'}>
        {fmt && (
          <div className="stat">
            <dt>Format</dt>
            <dd><FormatPill format={fmt} />{showNew && origFmt && <small>from {origFmt}</small>}</dd>
          </div>
        )}
        {dims && (
          <div className="stat">
            <dt>Dimensions</dt>
            <dd><b>{dims[0]} × {dims[1]}</b><small>{resized && origDims ? `was ${origDims[0]} × ${origDims[1]}` : mp(dims[0], dims[1])}</small></dd>
          </div>
        )}
        <div className="stat">
          <dt>File size</dt>
          <dd>
            {showNew ? <SizeChange before={item.size} after={out!.size} /> : <SizeChange before={bytes} />}
          </dd>
        </div>
      </dl>

      {canCrop && !showResult ? (
        <Cropper key={item.id} src={item.preview!.url} width={item.dims![0]} height={item.dims![1]} edit={item.edit} busy={item.status === 'working'} onChange={onEdit} />
      ) : (
        <div className={`canvas${m?.alpha ? ' checker' : ''}`}>
          {src ? <img src={src} alt={showResult ? `Converted ${out!.name}` : `Preview of ${item.name}`} />
            : item.preview === null || (m && m.kind.family !== 'image')
              ? <div className="nopreview"><b>{kindWord(m) || 'File'}</b><span>No preview for this kind of file</span></div>
              : <div className="loading" role="status"><span className="spin" aria-hidden="true" />Opening your photo…</div>}
          {item.status === 'working' && <div className="canvas-busy" role="status"><span className="spin" aria-hidden="true" />Converting…</div>}
        </div>
      )}

      <Facts items={facts} label="About this photo" />
    </section>
  )
}
