import { useEffect, useState } from 'react'
import { openPdf, type PdfInfo } from '../../tools/pdf/render.ts'
import { PageThumb } from '../PdfPages.tsx'
import { t } from '../../i18n/index.ts'

/** The PDF that will be saved, page by page, read back from the real file (so crops and page sizes are what you get). */
export default function PdfPreview({ blob }: { blob: Blob }) {
  const [info, setInfo] = useState<PdfInfo | { error: string }>()
  useEffect(() => {
    let dead = false, opened: PdfInfo | undefined
    openPdf(new File([blob], 'preview.pdf', { type: 'application/pdf' })).then(
      (i) => { opened = i; if (dead) void i.doc.loadingTask.destroy(); else setInfo(i) },
      (e: Error) => !dead && setInfo({ error: e.message }),
    )
    return () => { dead = true; if (opened) void opened.doc.loadingTask.destroy() }
  }, [blob])
  if (!info) return <p className="loading"><span className="spin" aria-hidden="true" /> {t('Opening your PDF…')}</p>
  if ('error' in info) return <p className="warn-note">{info.error}</p>
  const pw = info.numPages <= 2 ? 300 : info.numPages <= 8 ? 210 : 150
  return (
    <ol className="pgrid" style={{ '--cell': `${pw}px` } as React.CSSProperties} aria-label={t('Pages of your PDF')}>
      {Array.from({ length: info.numPages }, (_, i) => (
        <li key={i} className="pg ro"><PageThumb info={info} n={i + 1} width={pw} boxed /><span className="pg-bar"><b className="tnum">{i + 1}</b></span></li>
      ))}
    </ol>
  )
}
