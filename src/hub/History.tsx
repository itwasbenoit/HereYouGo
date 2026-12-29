import { useEffect, useMemo, useState } from 'react'
import { formatBytes } from '../lib/files.ts'
import { ago, historyBytes, thumbUrl, type HistoryRecord } from '../lib/history.ts'
import { FormatFlow, IconButton, SizeChange, Thumb } from '../ui/index.ts'

/** Recent conversions: previews and details only. The files themselves are never stored. */
export function History({ recs, onAgain, onRemove, onClear, note }: {
  recs: HistoryRecord[]
  onAgain: (r: HistoryRecord) => void; onRemove: (id: string) => void; onClear: () => void; note?: string
}) {
  const [confirm, setConfirm] = useState(false)
  const urls = useMemo(() => new Map(recs.map((r) => [r.id, thumbUrl(r)])), [recs])
  useEffect(() => () => urls.forEach((u) => u && URL.revokeObjectURL(u)), [urls])
  useEffect(() => { if (!recs.length) setConfirm(false) }, [recs.length])

  if (!recs.length) return null
  return (
    <section className="recent" id="recent" aria-label="Recent">
      <div className="sec">
        <h2>Recent</h2>
        {recs.length > 0 && <span className="tnum">{recs.length} {recs.length === 1 ? 'conversion' : 'conversions'} · uses about {formatBytes(historyBytes(recs))}</span>}
        <span className="recent-tools">
          {recs.length > 0 && !confirm && <button type="button" className="link" onClick={() => setConfirm(true)}>Delete all</button>}
          {confirm && (<><span className="muted">Delete all {recs.length}?</span><button type="button" className="btn-sm danger" onClick={() => { onClear(); setConfirm(false) }}>Yes, delete</button><button type="button" className="link" onClick={() => setConfirm(false)}>Cancel</button></>)}
        </span>
      </div>
      {note && <p className="notice" role="status">{note}</p>}
      {recs.length > 0 && (
        <ul className="gal">
          {recs.map((r) => (
            <li key={r.id} className="gal-item">
              <Thumb src={urls.get(r.id)} format={r.to} />
              <div className="gal-body">
                <b title={r.name}>{r.outName}</b>
                <span className="facts-row"><FormatFlow from={r.from} to={r.to} size="sm" /><SizeChange before={r.inBytes} after={r.outBytes} /></span>
                <small>{ago(r.at)}</small>
              </div>
              <div className="gal-act">
                {r.handle && <IconButton label="Convert again" onClick={() => onAgain(r)}>↻</IconButton>}
                <IconButton label="Remove" onClick={() => onRemove(r.id)}>×</IconButton>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
