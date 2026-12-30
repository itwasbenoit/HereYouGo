import { useEffect, useRef, useState } from 'react'
import type { PdfInfo } from '../tools/pdf/render.ts'
import { drawPage } from '../tools/pdf/render.ts'
import { t } from '../i18n/index.ts'

/** One page of a PDF, drawn only once it scrolls into view. */
export function PageThumb({ info, n, turn = 0, width = 220, boxed }: { info: PdfInfo; n: number; turn?: number; width?: number; /** every page in the same 3:4 frame, so portrait and landscape pages line up */ boxed?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect() } }, { rootMargin: '300px' })
    io.observe(el)
    return () => io.disconnect()
  }, [seen])
  useEffect(() => {
    if (!seen || !ref.current) return
    let stop = false
    void drawPage(info.doc, n, ref.current, { width: width * Math.min(2, window.devicePixelRatio || 1), turn, cancelled: () => stop }).catch(() => {})
    return () => { stop = true }
  }, [seen, info, n, turn, width])
  const canvas = <canvas ref={ref} className="pg-canvas" role="img" aria-label={t('Page {n}', { n })} width={width} height={Math.round(width * 1.3)} />
  return boxed ? <span className="pg-box">{canvas}</span> : canvas
}

/** Shows a canvas that was made elsewhere (a picture found inside a PDF). */
export function CanvasView({ canvas }: { canvas: HTMLCanvasElement }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => { host.current?.replaceChildren(canvas) }, [canvas])
  return <div className="cv" ref={host} />
}
