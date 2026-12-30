import { useEffect, useMemo, useState } from 'react'
import { formatBytes } from '../lib/files.ts'
import { ago, historyBytes, thumbUrl, type HistoryRecord } from '../lib/history.ts'
import { formatName } from '../lib/kinds.ts'
import { FormatPill, SizeChange } from '../ui/index.ts'
import { t } from '../i18n/index.ts'

const SHOWN = 6
const canon = (f: string) => { const k = f.toLowerCase(); return k === 'jpg' ? 'jpeg' : k }

/** Recent conversions: previews and details only. The files themselves are never stored. */
export function History({ recs, onAgain, onRemove, onClear, note }: {
  recs: HistoryRecord[]
  onAgain: (r: HistoryRecord) => void; onRemove: (id: string) => void; onClear: () => void; note?: string
}) {
  const [confirm, setConfirm] = useState(false)
  const [all, setAll] = useState(false)
  const urls = useMemo(() => new Map(recs.map((r) => [r.id, thumbUrl(r)])), [recs])
  useEffect(() => () => urls.forEach((u) => u && URL.revokeObjectURL(u)), [urls])
  useEffect(() => { if (!recs.length) setConfirm(false) }, [recs.length])

  if (!recs.length) return null
  const shown = all ? recs : recs.slice(0, SHOWN)
  return (
    <section className="recent" id="recent" aria-label={t('Recent')}>
      <div className="sect-h">
        <h2>{t('Recent')}</h2>
        <span className="rt">
          {!confirm && <button type="button" className="link" onClick={() => setConfirm(true)}>{t('Delete all')}</button>}
          {confirm && (<><span className="muted">{t('Delete all {n}? Frees about {size}.', { n: recs.length, size: formatBytes(historyBytes(recs)) })}</span><button type="button" className="btn-sm danger" onClick={() => { onClear(); setConfirm(false) }}>{t('Yes, delete')}</button><button type="button" className="link" onClick={() => setConfirm(false)}>{t('Cancel')}</button></>)}
        </span>
      </div>
      {note && <p className="notice" role="status">{note}</p>}
      <ul className="gal">
        {shown.map((r) => {
          const src = urls.get(r.id)
          return (
            <li key={r.id} className="gal-item">
              <span className="gal-thumb">{src ? <img src={src} alt="" loading="lazy" /> : <FormatPill format={r.to} size="sm" />}</span>
              <div className="gal-body">
                <b title={r.name}>{r.outName}</b>
                <span className="gal-meta">
                  <span className="gal-fmt">{formatName(canon(r.from))} <span aria-hidden="true">→</span><span className="sr-only">{t('to')}</span> {formatName(canon(r.to))}</span>
                  <SizeChange before={r.inBytes} after={r.outBytes} />
                  <span className="gal-ago">{ago(r.at)}</span>
                </span>
              </div>
              <div className="gal-act">
                {r.handle && <button type="button" className="gal-btn" title={t('Convert again')} aria-label={t('Convert {name} again', { name: r.name })} onClick={() => onAgain(r)}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>
                </button>}
                <button type="button" className="gal-btn" title={t('Remove')} aria-label={t('Remove {name}', { name: r.outName })} onClick={() => onRemove(r.id)}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      {recs.length > SHOWN && <button type="button" className="gal-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? t('Show fewer') : t('Show all {n}', { n: recs.length })}</button>}
    </section>
  )
}
