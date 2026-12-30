import { useEffect, useMemo, useRef, useState } from 'react'
import { baseName } from '../lib/names.ts'
import { download, formatBytes, saveMany } from '../lib/files.ts'
import type { FileMeta } from '../lib/metadata.ts'
import type { Family } from '../tools/text-pdf/layout.ts'
import { DEFAULTS, type DocInput, type Settings } from '../tools/text-pdf/build.ts'
import { decodeText } from '../tools/text-pdf/read.ts'
import { drawPage, openPdf, type PdfInfo } from '../tools/pdf/render.ts'
import { Segmented } from '../ui/index.ts'
import { Stat, Stats, StageFrame } from '../ui/Stage.tsx'
import { BenchCrumb } from './BenchCrumb.tsx'
import { DownloadBar, dl } from './DownloadBar.tsx'
import { Line, Stops } from './Fields.tsx'
import { FileBar } from './FileBar.tsx'
import { Panel, Step } from './Panel.tsx'
import type { StageItem } from './Stage.tsx'
import { PageThumb } from './PdfPages.tsx'
import { t } from '../i18n/index.ts'

export interface TextSource { id: string; file: File; meta: FileMeta }
type Mode = 'md' | 'txt'
type Margin = 'narrow' | 'normal' | 'wide'
const MARGINS: Record<Margin, number> = { narrow: 40, normal: 56, wide: 80 }
const SIZES = [9, 10, 11, 12, 14, 16]
const LIMIT = 4_000_000

/** What the PDF will look like, then the PDF. Markdown and text files, laid out here, on this device. */
export function TextBench({ sources, initial, skipped, onAdd, onRemove }: { sources: TextSource[]; initial?: Mode; skipped: number; onAdd: (files: File[]) => void; onRemove: (id: string) => void }) {
  const first = initial ?? (sources[0]?.meta.kind.format === 'md' ? 'md' : 'txt')
  const [mode, setMode] = useState<Mode | 'auto'>('auto')
  const [family, setFamily] = useState<Family>(first === 'md' ? 'sans' : 'mono')
  const [size, setSize] = useState(DEFAULTS.size)
  const [page, setPage] = useState<Settings['page']>('a4')
  const [margin, setMargin] = useState<Margin>('normal')
  const [numbers, setNumbers] = useState(false)
  const [join, setJoin] = useState(false)
  const [selId, setSelId] = useState<string>()
  const sel = sources.find((s) => s.id === selId) ?? sources[0]
  const modeOf = (s: TextSource): Mode => (mode === 'auto' ? (s.meta.kind.format === 'md' ? 'md' : 'txt') : mode)
  const settings: Settings = useMemo(() => ({ page, family, size, margin: MARGINS[margin], numbers }), [page, family, size, margin, numbers])

  // ---- reading the files --------------------------------------------------------------------------------------------
  const [texts, setTexts] = useState<Record<string, string | Error>>({})
  const reading = useRef(new Set<string>())
  useEffect(() => {
    for (const s of sources) {
      if (reading.current.has(s.id)) continue
      reading.current.add(s.id)
      if (s.file.size > LIMIT) { setTexts((x) => ({ ...x, [s.id]: new Error(t('This file is too big to lay out here. Try splitting it into smaller files.')) })); continue }
      s.file.arrayBuffer().then((b) => setTexts((x) => ({ ...x, [s.id]: decodeText(new Uint8Array(b)) })), () => setTexts((x) => ({ ...x, [s.id]: new Error(t('This file could not be read.')) })))
    }
  }, [sources])

  const docsOf = (list: TextSource[]): DocInput[] => list.flatMap((s) => { const t = texts[s.id]; return typeof t === 'string' ? [{ name: s.file.name, text: t, mode: modeOf(s) }] : [] })
  const shown = join ? sources : sel ? [sel] : []
  const ready = shown.every((s) => s.id in texts)
  const problem = shown.map((s) => texts[s.id]).find((t): t is Error => t instanceof Error)

  // ---- the preview: the real PDF, drawn page by page -----------------------------------------------------------------
  const [built, setBuilt] = useState<{ info: PdfInfo; bytes: number; pages: number; images: number; missing: string[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = useRef(0)
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const key = JSON.stringify([shown.map((s) => [s.id, modeOf(s)]), settings, ready])
  useEffect(() => {
    if (!ready || problem) { setBuilt(null); return }
    const mine = ++run.current
    setBusy(true); setError('')
    const timer = window.setTimeout(async () => {
      try {
        const { buildPdf } = await import('../tools/text-pdf/build.ts')
        const r = await buildPdf(docsOf(shown), settings)
        const info = await openPdf(new File([r.bytes as BlobPart], 'preview.pdf', { type: 'application/pdf' }))
        if (mine === run.current && !join && shown[0]) {
          const c = document.createElement('canvas')
          if (await drawPage(info.doc, 1, c, { width: 176 })) {
            // the top of the first page, as a square
            const sq = document.createElement('canvas'); sq.width = sq.height = 88
            sq.getContext('2d')!.drawImage(c, 0, 0, c.width, c.width, 0, 0, 88, 88)
            const url = sq.toDataURL('image/jpeg', 0.8)
            setThumbs((m) => ({ ...m, [shown[0].id]: url }))
          }
        }
        if (mine === run.current) { setBuilt({ info, bytes: r.bytes.length, pages: r.pages, images: r.images, missing: r.missing }); setBusy(false) }
      } catch (e) { if (mine === run.current) { setError(e instanceof Error && e.message ? t('We could not make this PDF.') + ' ' + e.message : t('We could not make this PDF.')); setBusy(false) } }
    }, 200)
    return () => window.clearTimeout(timer)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- saving ---------------------------------------------------------------------------------------------------------
  const [saving, setSaving] = useState(false)
  const outName = (s: TextSource) => `${baseName(s.file.name, 'document')}.pdf`
  const save = async () => {
    setSaving(true); setError('')
    try {
      const { buildPdf } = await import('../tools/text-pdf/build.ts')
      if (join || sources.length === 1) {
        const r = await buildPdf(docsOf(sources), settings)
        download(new Blob([r.bytes as BlobPart], { type: 'application/pdf' }), sources.length === 1 ? outName(sources[0]) : 'hereyougo-text.pdf')
      } else {
        const files: { name: string; blob: Blob }[] = []
        for (const s of sources) { const d = docsOf([s]); if (!d.length) continue; const r = await buildPdf(d, settings); files.push({ name: outName(s), blob: new Blob([r.bytes as BlobPart], { type: 'application/pdf' }) }) }
        await saveMany(files, 'hereyougo-pdfs.zip')
      }
    } catch { setError(t('We could not make the PDF.')) }
    setSaving(false)
  }

  const cur = built // the last PDF stays on screen, a little faded, while the next one is made
  const pw = cur?.pages === 1 ? 440 : !cur || cur.pages <= 6 ? 330 : cur.pages <= 12 ? 230 : 160
  const kindName = (s: TextSource) => (modeOf(s) === 'md' ? 'Markdown' : t('Text'))
  const empty = ready && !problem && shown.every((s) => { const t = texts[s.id]; return typeof t === 'string' && !t.trim() })
  const notes: string[] = []
  if (cur?.missing.length) notes.push(t('These characters have no font here and are left out: {chars}', { chars: cur.missing.slice(0, 8).join(' ') + (cur.missing.length > 8 ? ' …' : '') }))
  if (cur?.images) notes.push(t('{n, plural, one {A picture in the Markdown is not included.} other {# pictures in the Markdown are not included.}}', { n: cur.images }))

  const stats = (
    <Stats id={sel?.id}>
      {sel && <Stat label={t('Type')}><b>{t('{kind} → PDF', { kind: kindName(sel) })}</b></Stat>}
      {cur && <Stat label={t('Pages')}><b>{cur.pages}</b><small>{cur.pages === 1 ? 'page' : 'pages'}</small></Stat>}
      {cur && <Stat label={t('File size')}><b>{formatBytes(cur.bytes)}</b></Stat>}
    </Stats>
  )
  const items = sources.map((s): StageItem => ({ id: s.id, name: s.file.name, size: s.file.size, meta: s.meta, status: 'idle', preview: thumbs[s.id] ? ({ url: thumbs[s.id] } as StageItem['preview']) : undefined }))

  return (
    <main className="bench">
      <BenchCrumb skipped={skipped} />
      <div className="bench-grid">
        <div className="stage-col">
          <StageFrame label={t('Your PDF')} top={
            <FileBar items={items} selected={join ? '' : sel?.id ?? ''} title={join ? t('{n} files in one PDF', { n: sources.length }) : sel?.file.name ?? ''} stats={stats}
              onSelect={(id) => setSelId(id)} onRemove={onRemove} onAdd={onAdd} />
          }>
            {problem ? <p className="warn-note" role="alert">{problem.message}</p>
              : empty ? <p className="warn-note">{t('This file is empty, so the PDF would have no pages.')}</p>
              : error ? <p className="warn-note" role="alert">{error}</p>
              : cur ? (
                <div className={`text-pages${busy ? ' busy' : ''}`} aria-busy={busy}>
                  <ol className="pgrid" style={{ '--cell': `${pw}px` } as React.CSSProperties}>
                    {Array.from({ length: cur.pages }, (_, i) => (
                      <li key={i} className="pg"><PageThumb info={cur.info} n={i + 1} width={pw} boxed /><span className="pg-bar"><b className="tnum">{i + 1}</b></span></li>
                    ))}
                  </ol>
                </div>
              ) : <p className="loading"><span className="spin" aria-hidden="true" /> {t('Laying out your pages…')}</p>}
          </StageFrame>
          <DownloadBar
            summary={saving ? <span className="dl-wait"><span className="spin" aria-hidden="true" />{t('Making your PDF…')}</span> : cur ? `${t('{n, plural, one {# page} other {# pages}}', { n: cur.pages })} · ${formatBytes(cur.bytes)}` : ''}
            label={sources.length > 1 && !join ? dl('Download {n} PDFs', { n: sources.length }) : dl('Download PDF')} disabled={saving || !ready || !!problem || empty || !sources.length} onClick={() => void save()}
            note={notes.length ? <>{notes.map((n) => <p key={n} className="warn-note">{n}</p>)}</> : undefined}
          />
        </div>
        <Panel>
          <Step title={t('Adjust')}>
            <div className="adj">
              <Line label={t('Read as')}><Segmented small label={t('Read as')} options={[{ value: 'md' as Mode, label: 'Markdown' }, { value: 'txt' as Mode, label: t('Plain text') }]} value={mode === 'auto' ? modeOf(sel) : mode} onChange={setMode} /></Line>
              <Line label={t('Font')}><Segmented small label={t('Font')} options={[{ value: 'sans' as Family, label: t('Sans') }, { value: 'serif' as Family, label: t('Serif') }, { value: 'mono' as Family, label: t('Mono') }]} value={family} onChange={setFamily} /></Line>
              <div className="fld"><span className="fld-row"><span>{t('Size')} <b className="tnum">{t('{n} pt', { n: size })}</b></span></span>
                <Stops label={t('Text size')} stops={SIZES} value={size} text={(v) => String(v)} onChange={setSize} /></div>
              <Line label={t('Page')}><Segmented small label={t('Page')} options={[{ value: 'a4' as const, label: 'A4' }, { value: 'letter' as const, label: 'Letter' }]} value={page} onChange={setPage} /></Line>
              <Line label={t('Margins')}><Segmented small label={t('Margins')} options={[{ value: 'narrow' as Margin, label: t('Narrow') }, { value: 'normal' as Margin, label: t('Normal') }, { value: 'wide' as Margin, label: t('Wide') }]} value={margin} onChange={setMargin} /></Line>
              <Line label={t('Numbers')}><Segmented small label={t('Page numbers')} options={[{ value: 'off', label: t('Off') }, { value: 'on', label: t('On') }]} value={numbers ? 'on' : 'off'} onChange={(v) => setNumbers(v === 'on')} /></Line>
              {sources.length > 1 && <Line label={t('Files')}><Segmented small label={t('Files')} options={[{ value: 'each', label: t('Each its own') }, { value: 'one', label: t('One PDF') }]} value={join ? 'one' : 'each'} onChange={(v) => setJoin(v === 'one')} /></Line>}
            </div>
          </Step>
        </Panel>
      </div>
    </main>
  )
}
