import { useEffect, useMemo, useRef, useState } from 'react'
import { download, formatBytes } from '../lib/files.ts'
import type { FileMeta } from '../lib/metadata.ts'
import { formatName } from '../lib/kinds.ts'
import { ArchiveError, makeZip, openArchive, type Opened } from '../tools/archive/engine.ts'
import { canContinue, folderOf, matching, nameOf, totalSize, zipName } from '../tools/archive/entries.ts'
import { Segmented } from '../ui/index.ts'
import { Stat, Stats, StageFrame } from '../ui/Stage.tsx'
import { BenchCrumb } from './BenchCrumb.tsx'
import { DownloadBar, dl } from './DownloadBar.tsx'
import { FileBar } from './FileBar.tsx'
import { Panel, Step } from './Panel.tsx'
import type { StageItem } from './Stage.tsx'
import { t } from '../i18n/index.ts'

export interface ArchiveSource { id: string; file: File; meta: FileMeta }
type Load = { status: 'loading' } | { status: 'ready'; open: Opened } | { status: 'locked'; open: Opened; wrong?: string } | { status: 'error'; message: string }
type Mode = 'file' | 'zip'
const SHOWN = 400

/** Look inside an archive, tick what you want, take it out. RAR and 7z can be opened but not made: those are made by other programs. */
export function ArchiveBench({ sources, skipped, initial, onAdd, onRemove, onBack, onContinue }: {
  sources: ArchiveSource[]; skipped: number; initial?: Mode
  /** take these files out and carry on with them in the app: convert, edit, join */
  onContinue: (archiveId: string, files: File[]) => void
  onAdd: (files: File[]) => void; onRemove: (id: string) => void; onBack?: () => void
}) {
  const [selId, setSelId] = useState<string>()
  const sel = sources.find((s) => s.id === selId) ?? sources[0]
  const [mode, setMode] = useState<Mode>(initial ?? 'file')
  const [loads, setLoads] = useState<Record<string, Load>>({})
  const [ticked, setTicked] = useState<Record<string, Set<string>>>({})
  const [q, setQ] = useState('')
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pw, setPw] = useState('')
  const started = useRef(new Set<string>())
  const loadsRef = useRef(loads); loadsRef.current = loads

  useEffect(() => {
    for (const s of sources) {
      if (started.current.has(s.id)) continue
      started.current.add(s.id)
      setLoads((m) => ({ ...m, [s.id]: { status: 'loading' } }))
      openArchive(s.file).then(
        (open) => { setLoads((m) => ({ ...m, [s.id]: open.locked ? { status: 'locked', open } : { status: 'ready', open } })); if (!open.locked) setTicked((t) => ({ ...t, [s.id]: new Set(open.entries.map((e) => e.path)) })) },
        (e: Error) => setLoads((m) => ({ ...m, [s.id]: { status: 'error', message: e.message } })),
      )
    }
  }, [sources])
  useEffect(() => () => { for (const l of Object.values(loadsRef.current)) if (l.status === 'ready' || l.status === 'locked') l.open.close() }, [])
  useEffect(() => { setQ(''); setMore(false); setError(''); setPw('') }, [sel?.id])

  const load = sel ? loads[sel.id] : undefined
  const open = load?.status === 'ready' ? load.open : undefined
  const entries = open?.entries ?? []
  const picks = (sel && ticked[sel.id]) || new Set<string>()
  const shown = useMemo(() => matching(entries, q), [entries, q])
  const chosen = entries.filter((e) => picks.has(e.path))
  const setPicks = (next: Set<string>) => sel && setTicked((t) => ({ ...t, [sel.id]: next }))
  const toggle = (p: string) => { const n = new Set(picks); if (!n.delete(p)) n.add(p); setPicks(n) }
  const allShown = shown.length > 0 && shown.every((e) => picks.has(e.path))
  const toggleShown = () => { const n = new Set(picks); for (const e of shown) allShown ? n.delete(e.path) : n.add(e.path); setPicks(n) }

  const unlock = async () => {
    if (load?.status !== 'locked' || !sel) return
    setBusy(true)
    try {
      const o = await load.open.unlock(pw)
      setLoads((m) => ({ ...m, [sel.id]: { status: 'ready', open: o } }))
      setTicked((t) => ({ ...t, [sel.id]: new Set(o.entries.map((e) => e.path)) }))
    } catch (e) { setLoads((m) => ({ ...m, [sel.id]: { status: 'locked', open: load.open, wrong: (e as Error).message } })); setPw('') }
    setBusy(false)
  }

  const save = async () => {
    if (!open || !sel || !chosen.length) return
    setBusy(true); setError('')
    try {
      const files = []
      for (const e of chosen) files.push({ path: e.path, blob: await open.read(e.path) })
      if (oneFile && files.length === 1) download(files[0].blob, nameOf(files[0].path))
      else download(await makeZip(files), zipName([sel.file.name]))
    } catch (e) { setError(e instanceof ArchiveError ? e.message : t('Something went wrong while taking the files out. The archive may be damaged.')) }
    setBusy(false)
  }

  const workable = chosen.filter((e) => canContinue(e.path))
  const carryOn = async () => {
    if (!open || !sel || !workable.length) return
    setBusy(true); setError('')
    try {
      const files: File[] = []
      for (const e of workable) files.push(new File([await open.read(e.path)], nameOf(e.path), { lastModified: e.modified ? e.modified / 1e6 : Date.now() }))
      onContinue(sel.id, files)
    } catch (e) { setError(e instanceof ArchiveError ? e.message : t('Something went wrong while taking the files out.')); setBusy(false) }
  }

  const items: StageItem[] = sources.map((s) => ({ id: s.id, name: s.file.name, size: s.file.size, meta: s.meta, status: loads[s.id]?.status === 'loading' ? 'working' : loads[s.id]?.status === 'error' ? 'error' : 'idle' }))
  const fmt = sel ? formatName(sel.meta.kind.format) : ''
  const oneFile = mode === 'file' && chosen.length === 1

  return (
    <main className="bench">
      <BenchCrumb onBack={onBack} skipped={skipped} />
      <div className="bench-grid">
        <div className="stage-col">
          {sel && (
            <StageFrame label={t('Inside the archive')} top={
              <FileBar items={items} selected={sel.id} title={sel.file.name} onSelect={setSelId} onRemove={onRemove} onAdd={onAdd}
                stats={<Stats id={sel.id}>
                  <Stat label={t('Type')}><b>{fmt}</b></Stat>
                  {open && <Stat label={t('Files')}><b>{entries.length}</b><small>{entries.length === 1 ? 'file' : 'files'}</small></Stat>}
                  {open && <Stat label={t('Unpacked')}><b>{formatBytes(totalSize(entries))}</b></Stat>}
                  <Stat label={t('File size')}><b>{formatBytes(sel.file.size)}</b></Stat>
                </Stats>} />
            }>
              {!load || load.status === 'loading' ? <p className="loading"><span className="spin" aria-hidden="true" /> {t('Opening your {format} file…', { format: fmt })}</p>
                : load.status === 'error' ? <div className="nopreview" role="alert"><b>{t('Oops')}</b><span>{load.message}</span></div>
                : load.status === 'locked' ? (
                  <form className="arc-lock" onSubmit={(e) => { e.preventDefault(); void unlock() }}>
                    <b>{t('This archive has a password')}</b>
                    <p>{sel.meta.kind.format === 'zip' ? t('Type it to look inside.') : t('Type it to look inside. Some locked RAR and 7z files cannot be opened in a browser yet.')}</p>
                    <div className="arc-lock-row">
                      <input type="password" value={pw} autoComplete="off" aria-label={t('Password')} onChange={(e) => setPw(e.target.value)} />
                      <button type="submit" className="btn-ink" disabled={busy || !pw}>{t('Open')}</button>
                    </div>
                    {load.wrong && <p className="warn-note" role="alert">{load.wrong}</p>}
                  </form>
                ) : entries.length === 0 ? <div className="nopreview"><b>{t('Empty')}</b><span>{t('There is nothing inside this archive.')}</span></div>
                : (
                  <div className="arc">
                    <div className="arc-tools">
                      <input type="search" className="arc-find" placeholder={t('Search by name')} aria-label={t('Search files')} value={q} onChange={(e) => { setQ(e.target.value); setMore(false) }} />
                      <span className="arc-count tnum">{t('{n} of {total} ticked', { n: picks.size, total: entries.length })}</span>
                    </div>
                    <div className="arc-list" role="group" aria-label={t('Files in the archive')}>
                      <label className="arc-row arc-head"><input type="checkbox" checked={allShown} onChange={toggleShown} /><span>{q ? t('All that match') : t('All files')}</span></label>
                      {(more ? shown : shown.slice(0, SHOWN)).map((e) => (
                        <label key={e.path} className="arc-row">
                          <input type="checkbox" checked={picks.has(e.path)} onChange={() => toggle(e.path)} />
                          <span className="arc-name" title={e.path}>{folderOf(e.path) && <i>{folderOf(e.path)}/</i>}{nameOf(e.path)}</span>
                          <span className="arc-size tnum">{formatBytes(e.size)}</span>
                        </label>
                      ))}
                      {!shown.length && <p className="arc-none">{t('Nothing matches “{q}”.', { q })}</p>}
                      {!more && shown.length > SHOWN && <button type="button" className="link solo" onClick={() => setMore(true)}>{t('Show all {n} files', { n: shown.length })}</button>}
                    </div>
                  </div>
                )}
            </StageFrame>
          )}
          {open && entries.length > 0 && (
            <DownloadBar
              summary={busy ? <span className="dl-wait"><span className="spin" aria-hidden="true" />{t('Taking files out…')}</span> : <span className="dl-sum-t">{chosen.length} {chosen.length === 1 ? 'file' : 'files'} · {formatBytes(totalSize(chosen))}</span>}
              label={oneFile ? dl('Download file') : dl('Download ZIP')}
              disabled={busy || !chosen.length}
              onClick={() => void save()}
              secondary={workable.length > 0 ? <button type="button" className="btn-line" disabled={busy} onClick={() => void carryOn()}>{workable.length === 1 ? t('Edit or convert this file') : t('Edit or convert {n} files', { n: workable.length })}</button> : undefined}
              note={error ? <p className="warn-note" role="alert">{error}</p> : undefined}
            />
          )}
        </div>
        <Panel>
          <Step title={t('Save as')}>
            <Segmented label={t('Save as')} value={oneFile ? 'file' : 'zip'} onChange={setMode}
              options={[{ value: 'file', label: t('Just the file'), disabled: chosen.length !== 1, title: chosen.length === 1 ? undefined : t('Tick one file to save it on its own') }, { value: 'zip', label: 'ZIP' }]} />
          </Step>
        </Panel>
      </div>
    </main>
  )
}
