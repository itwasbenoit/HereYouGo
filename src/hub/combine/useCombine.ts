// Many pictures, ONE file. The pictures stay on the photo workbench (same stage, same crop and turn); this is the
// engine room behind the PDF and GIF choices in the Format row.
//   PDF is cheap, so it stays live like photos: change anything and the new PDF is made after a short pause.
//   GIF is slow, so it starts on a button and a change afterwards only marks the old one out of date.
import { useCallback, useEffect, useRef, useState } from 'react'
import { baseName } from '../../lib/names.ts'
import type { Combine } from '../../lib/planner.ts'
import type { Edit } from '../../tools/image-convert/edit.ts'
import type { ConvertPool } from '../../tools/image-convert/runner.ts'
import { defaultSettings as gifDefaults, type PicGifSettings } from '../../tools/image-gif/settings.ts'
import { runPicturesGif } from '../../tools/image-gif/runner.ts'
import { mergeParts, type PageFit, type Part } from '../../tools/pdf/ops.ts'
import { pictureForPdf } from '../../tools/pdf/pictures.ts'
import { useJobs } from '../useJobs.ts'
import { t } from '../../i18n/index.ts'

export interface CombineItem { id: string; file: File; alpha: boolean; edit?: Edit }
export interface CombinedOut { kind: Combine; /** what the settings and pictures were when this was made */ key: string; blob: Blob; name: string; count: number; /** GIF only */ url?: string; seconds?: number; width?: number; height?: number }
export type CombineStatus = 'idle' | 'working' | 'error'

export const PDF_QUALITY = 0.9
const DELAY = 350

/** Remembers one prepared picture per file, until the file, its edit or the settings it was made for change. */
function useCache<T>() {
  const m = useRef(new Map<string, { key: string; value: T }>())
  return useCallback(async (id: string, key: string, make: () => Promise<T>): Promise<T> => {
    const hit = m.current.get(id)
    if (hit?.key === key) return hit.value
    const value = await make()
    m.current.set(id, { key, value })
    return value
  }, [])
}

export function useCombine({ kind, items, pool }: { kind: Combine | null; items: CombineItem[]; pool: ConvertPool }) {
  const [fit, setFit] = useState<PageFit>('image')
  const [quality, setQuality] = useState(PDF_QUALITY)
  const [gif, setGif] = useState<PicGifSettings>(gifDefaults)
  // PDF is made live, right here. GIF is a slow job on the shared board (progress, cancel, out of date).
  const [pdf, setPdf] = useState<CombinedOut>()
  const [pdfStatus, setPdfStatus] = useState<CombineStatus>('idle')
  const [pdfError, setPdfError] = useState('')
  const { board, jobs } = useJobs<CombinedOut>({ release: (o) => { if (o.url) URL.revokeObjectURL(o.url) } })
  const job = jobs.gif ?? {}
  const token = useRef(0)
  const prepPdf = useCache<Part>()
  const prepGif = useCache<Blob>()
  const itemsRef = useRef(items); itemsRef.current = items

  const shape = JSON.stringify(items.map((i) => [i.id, i.alpha, i.edit]))
  const key = kind === 'pdf' ? JSON.stringify([shape, fit, quality]) : kind === 'gif' ? JSON.stringify([shape, gif]) : ''
  const out = kind === 'pdf' ? pdf : kind === 'gif' ? job.out : undefined
  const fresh = !!out && out.key === key
  const name = (ext: string) => (items.length === 1 ? baseName(items[0].file.name, 'picture') : 'pictures') + `.${ext}`

  // Leaving PDF or GIF drops what was made and stops anything still running.
  useEffect(() => {
    if (kind !== 'gif') board.drop('gif')
    if (kind !== 'pdf') { setPdf(undefined); setPdfStatus('idle'); setPdfError('') }
  }, [kind, board])

  // ---- PDF: live ------------------------------------------------------------------------------------------------------
  useEffect(() => {
    if (kind !== 'pdf' || !items.length) return
    const mine = ++token.current
    const stale = () => token.current !== mine
    setPdfStatus('working'); setPdfError('')
    const timer = window.setTimeout(async () => {
      try {
        const list = itemsRef.current
        const parts: Part[] = []
        for (const it of list) {
          parts.push(await prepPdf(it.id, JSON.stringify([it.alpha, quality, it.edit]), () => pictureForPdf(pool, it.file, { alpha: it.alpha, quality, edit: it.edit })))
          if (stale()) return
        }
        const bytes = await mergeParts(parts, fit)
        if (stale()) return
        setPdf({ kind: 'pdf', key, blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }), name: name('pdf'), count: list.length })
        setPdfStatus('idle')
      } catch (e) { if (!stale()) { setPdfError((e as Error).message || t('Something went wrong. Try again.')); setPdfStatus('error') } }
    }, DELAY)
    return () => { window.clearTimeout(timer); token.current++ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, key])

  // ---- GIF: on a button ------------------------------------------------------------------------------------------------
  const make = useCallback(() => {
    if (kind !== 'gif') return Promise.resolve()
    const list = itemsRef.current
    return board.start('gif', key, async ({ report, onCancel, cancelled }) => {
      const pictures: Blob[] = []
      for (let i = 0; i < list.length; i++) {
        const it = list[i]
        pictures.push(await prepGif(it.id, JSON.stringify([it.alpha, it.edit, gif.width, gif.background]), async () =>
          (await pool.run(it.file, { to: it.alpha ? 'png' : 'jpeg', quality: 0.92, background: gif.background, maxEdge: Math.round(gif.width * 2.5), rotate: it.edit?.rotate, crop: it.edit?.crop })).blob))
        if (cancelled()) throw Object.assign(new Error('Stopped.'), { code: 'cancelled' })
        report(((i + 1) / list.length) * 0.2)
      }
      const go = runPicturesGif(pictures, gif, (f, phase) => report(phase === 'colours' ? 0.2 + f * 0.1 : 0.3 + f * 0.7))
      onCancel(go.cancel)
      const r = await go.promise
      return { kind: 'gif', key, blob: r.blob, url: URL.createObjectURL(r.blob), name: name('gif'), count: r.frames, seconds: r.seconds, width: r.width, height: r.height } satisfies CombinedOut
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, key, gif, pool, board])

  const cancel = useCallback(() => { token.current++; board.cancel('gif'); setPdfStatus('idle') }, [board])

  const status: CombineStatus = kind === 'gif' ? (job.progress !== undefined ? 'working' : job.failed ? 'error' : 'idle') : pdfStatus
  return {
    fit, setFit, quality, setQuality, gif, patchGif: (p: Partial<PicGifSettings>) => setGif((g) => ({ ...g, ...p })),
    out, fresh, status, error: kind === 'gif' ? job.failed ?? '' : pdfError, progress: job.progress ?? 0, make, cancel,
  }
}
export type CombineApi = ReturnType<typeof useCombine>
