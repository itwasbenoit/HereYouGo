import { useEffect, useMemo, useRef, useState } from 'react'
import { download, formatBytes, zipFiles } from '../lib/files.ts'
import type { PdfAction as PdfAct } from '../tools/registry.ts'
import { formatName } from '../lib/kinds.ts'
import { baseName, pad } from '../lib/names.ts'
import type { FileMeta } from '../lib/metadata.ts'
import type { ConvertPool } from '../tools/image-convert/runner.ts'
import { addTurn, type Turn } from '../tools/image-convert/edit.ts'
import { shrinkPdf } from '../tools/pdf/compress.ts'
import { PAGE_FITS, pictureForPdf } from '../tools/pdf/pictures.ts'
import { cutsEvery, groupsFromCuts, loadPdf, mergeParts, pagesLabel, paperName, parseRanges, pickPages, type PageFit, type PageRef, type Part } from '../tools/pdf/ops.ts'
import { canvasToBlob, drawPage, findImages, openPdf, pageSize, type Found, type PdfInfo } from '../tools/pdf/render.ts'
import { formatTone, FormatPill, IconButton, Segmented, SizeChange, Slider } from '../ui/index.ts'
import { Stat, Stats, StageFrame, ToolGroup } from '../ui/Stage.tsx'
import { DownloadBar, dl } from './DownloadBar.tsx'
import { FileBar } from './FileBar.tsx'
import type { StageItem } from './Stage.tsx'
import { BenchCrumb } from './BenchCrumb.tsx'
import { Step, Panel } from './Panel.tsx'
import { QUALITY_MARKS } from './Fields.tsx'
import { CanvasView, PageThumb } from './PdfPages.tsx'
import { moved, useReorder } from './reorder.ts'
import { t } from '../i18n/index.ts'

export interface PdfSource { id: string; file: File; meta: FileMeta }
type Info = { status: 'loading' } | { status: 'ready'; info: PdfInfo } | { status: 'error'; message: string }

const base = (name: string) => baseName(name)
const TONES = ['blue', 'orange', 'green', 'purple', 'pink', 'teal']
/** What you are looking at (the switcher on the stage) and what you get out (a real format). */
type View = 'pages' | 'split' | 'pictures'
type Out = 'pdf' | 'jpeg' | 'png'
/** Tool pages open on one of these. */
const START: Record<PdfAct, [View, Out]> = { merge: ['pages', 'pdf'], pages: ['pages', 'pdf'], split: ['split', 'pdf'], images: ['pictures', 'jpeg'], jpg: ['pages', 'jpeg'], smaller: ['pages', 'pdf'] }
const DPI_MARKS = [{ v: 72, label: '72' }, { v: 150, label: '150' }, { v: 220, label: '220' }, { v: 300, label: '300' }]
const MIME = { jpeg: 'image/jpeg', png: 'image/png' } as const

export function PdfBench({ sources, pool, initial, skipped, onAdd, onRemove }: {
  sources: PdfSource[]; pool: ConvertPool; initial?: PdfAct; skipped: number
  onAdd: (files: File[]) => void; onRemove: (id: string) => void
}) {
  const pdfs = sources.filter((s) => s.meta.kind.family === 'pdf')
  const pics = sources.length - pdfs.length
  const [view, setView] = useState<View>(initial ? START[initial][0] : 'pages')
  const [out, setOut] = useState<Out>(initial ? START[initial][1] : 'pdf')
  const [how, setHow] = useState<'cuts' | 'pick'>('cuts')
  // which PDF the one-file actions work on
  const [selId, setSelId] = useState<string>()
  const sel = pdfs.find((p) => p.id === selId) ?? pdfs[0]

  // ---- reading the PDFs ---------------------------------------------------------------------------------------------
  const [infos, setInfos] = useState<Record<string, Info>>({})
  const started = useRef(new Set<string>())
  useEffect(() => {
    for (const p of pdfs) {
      if (started.current.has(p.id)) continue
      started.current.add(p.id)
      setInfos((m) => ({ ...m, [p.id]: { status: 'loading' } }))
      openPdf(p.file).then(
        (info) => setInfos((m) => ({ ...m, [p.id]: { status: 'ready', info } })),
        (e: Error) => setInfos((m) => ({ ...m, [p.id]: { status: 'error', message: e.message } })),
      )
    }
  }, [pdfs])
  const infosRef = useRef(infos); infosRef.current = infos
  useEffect(() => () => { for (const i of Object.values(infosRef.current)) if (i.status === 'ready') void i.info.doc.loadingTask.destroy() }, [])
  const infoOf = (id?: string): Info | undefined => (id ? infos[id] : undefined)
  const selInfo = infoOf(sel?.id)
  const ready = selInfo?.status === 'ready' ? selInfo.info : undefined

  // A small first-page picture for every file, so the list looks like the one for photos.
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const thumbStarted = useRef(new Set<string>())
  const urls = useRef<string[]>([])
  useEffect(() => {
    for (const s of sources) {
      if (thumbStarted.current.has(s.id)) continue
      if (s.meta.kind.family === 'image') { thumbStarted.current.add(s.id); const u = URL.createObjectURL(s.file); urls.current.push(u); setThumbs((t) => ({ ...t, [s.id]: u })); continue }
      const inf = infos[s.id]
      if (inf?.status !== 'ready') continue
      thumbStarted.current.add(s.id)
      const c = document.createElement('canvas')
      void drawPage(inf.info.doc, 1, c, { width: 96 }).then(() => canvasToBlob(c, 'image/jpeg', 0.7)).then((b) => { const u = URL.createObjectURL(b); urls.current.push(u); setThumbs((t) => ({ ...t, [s.id]: u })) }).catch(() => {})
    }
  }, [sources, infos])
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])
  const [paper, setPaper] = useState<Record<string, string>>({})
  useEffect(() => {
    for (const [id, inf] of Object.entries(infos)) if (inf.status === 'ready' && paper[id] === undefined) { setPaper((p) => ({ ...p, [id]: '' })); void pageSize(inf.info.doc, 1).then((z) => setPaper((p) => ({ ...p, [id]: paperName(z.w, z.h) }))) }
  }, [infos, paper])

  // What is offered follows what the file really is: a one-page PDF has nothing to cut or reorder.
  const canSplit = (ready?.numPages ?? 0) > 1
  const multi = sources.length > 1 || pics > 0
  const v: View = pdfs.length === 0 ? 'pages' : view === 'split' && !canSplit && ready ? 'pages' : view
  const splitting = v === 'split'
  const act: PdfAct = v === 'pictures' ? 'images' : v === 'split' ? 'split' : multi ? 'merge' : out === 'pdf' ? 'pages' : 'jpg'
  const splitMode = how
  // Only formats that make sense for what is on the stage.
  const picOut: 'jpeg' | 'png' = out === 'png' ? 'png' : 'jpeg'
  const showFormat = pdfs.length > 0 && (v === 'pictures' || (v === 'pages' && !multi) || (v === 'split' && how === 'pick'))
  const pagesAsPictures = (v === 'pages' && !multi && out !== 'pdf') || (v === 'split' && how === 'pick' && out !== 'pdf')
  const single = ready?.numPages === 1
  // Thumbnails shrink as the PDF gets longer, so 30 pages are a screen or two, not twenty.
  const pw = !ready || ready.numPages <= 2 ? 300 : ready.numPages <= 8 ? 210 : 150
  const gridStyle = { '--cell': `${pw}px` } as React.CSSProperties

  // ---- state per action -----------------------------------------------------------------------------------------------
  const [order, setOrder] = useState<string[]>([])
  const ordered = useMemo(() => { const have = new Set(sources.map((s) => s.id)); const first = order.filter((i) => have.has(i)); return [...first, ...sources.map((s) => s.id).filter((i) => !first.includes(i))].map((i) => sources.find((s) => s.id === i)!) }, [order, sources])
  const [fit, setFit] = useState<PageFit>('image')
  const [edits, setEdits] = useState<Record<string, PageRef[]>>({})
  const pagesOf = (id: string, n: number): PageRef[] => edits[id] ?? Array.from({ length: n }, (_, page) => ({ page, turn: 0 }))
  const [cutsBy, setCutsBy] = useState<Record<string, number[]>>({})
  const [picksBy, setPicksBy] = useState<Record<string, number[]>>({})
  const [typed, setTyped] = useState('')
  const [dpi, setDpi] = useState(150)
  const [picQuality, setPicQuality] = useState(0.92)
  const [found, setFound] = useState<Record<string, { items: Found[]; done: boolean; page: number }>>({})
  const scanning = useRef(new Set<string>())
  const [skip, setSkip] = useState<Set<string>>(new Set())
  const [marked, setMarked] = useState<number[]>([]) // pages picked on the stage (positions), for turning, moving, deleting
  const anchor = useRef(0)
  /** Click picks one, shift-click picks a range, ctrl/cmd-click adds or removes one. */
  const clickPick = (i: number, e: React.MouseEvent, cur: number[], additive = false): number[] => {
    if (e.shiftKey) { const [a, b] = [Math.min(anchor.current, i), Math.max(anchor.current, i)]; return [...new Set([...cur, ...Array.from({ length: b - a + 1 }, (_, k) => a + k)])] }
    anchor.current = i
    if (additive || e.metaKey || e.ctrlKey) return cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]
    return cur.length === 1 && cur[0] === i ? [] : [i]
  }
  // Quality: like photos, lower it and the file gets smaller. 100% leaves the pictures inside untouched.
  const [quality, setQuality] = useState(initial === 'smaller' ? 0.7 : 1)
  const squeezing = quality < 0.99
  const [built, setBuilt] = useState<{ key: string; status: 'working' | 'done' | 'error'; bytes?: Uint8Array; message?: string }>()
  const builtRun = useRef(0)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [said, setSaid] = useState('')

  // Look inside the PDF for pictures as soon as that is what the person wants.
  useEffect(() => {
    if (act !== 'images' || !sel || !ready || scanning.current.has(sel.id)) return
    const id = sel.id
    scanning.current.add(id)
    setFound((f) => ({ ...f, [id]: { items: [], done: false, page: 0 } }))
    void findImages(ready.doc, (item) => setFound((f) => ({ ...f, [id]: { ...f[id], items: [...f[id].items, item] } })), (page) => setFound((f) => ({ ...f, [id]: { ...f[id], page } }))).then(() => setFound((f) => ({ ...f, [id]: { ...f[id], done: true } })))
  }, [act, sel, ready])

  const drag = useReorder((from, to) => {
    if (act === 'merge') setOrder(moved(ordered.map((s) => s.id), from, to))
    else if (sel && ready) setEdits((e) => ({ ...e, [sel.id]: moved(pagesOf(sel.id, ready.numPages), from, to) }))
  })

  // ---- split plan: cuts between pages, or pages picked out ---------------------------------------------------------------
  const total = ready?.numPages ?? 0
  const cuts = useMemo(() => new Set(cutsBy[sel?.id ?? ''] ?? []), [cutsBy, sel?.id])
  const picks = useMemo(() => new Set(picksBy[sel?.id ?? ''] ?? []), [picksBy, sel?.id])
  const setCuts = (xs: number[]) => sel && setCutsBy((m) => ({ ...m, [sel.id]: xs }))
  const setPicks = (xs: number[]) => sel && setPicksBy((m) => ({ ...m, [sel.id]: xs }))
  const toggle = (set: Set<number>, n: number) => { const c = new Set(set); if (c.has(n)) c.delete(n); else c.add(n); return [...c] }
  const groups = useMemo(() => (splitMode === 'cuts' ? groupsFromCuts(cuts, total) : picks.size ? [[...picks].sort((a, b) => a - b)] : []), [splitMode, cuts, picks, total])
  const partOf = useMemo(() => { const m = new Map<number, number>(); groups.forEach((g, i) => g.forEach((p) => m.set(p, i))); return m }, [groups])
  const tone = (i: number) => ({ '--tone': `var(--${TONES[i % TONES.length]})` }) as React.CSSProperties
  const typedErr = (() => { if (!typed.trim()) return ''; const r = parseRanges(typed, total); return 'error' in r ? r.error : '' })()
  const applyTyped = (text: string) => { setTyped(text); const r = parseRanges(text, total); if (!('error' in r)) setPicks([...new Set(r.groups.flat())]) }

  // ---- making the file ------------------------------------------------------------------------------------------------
  const bytesOf = async (f: File) => new Uint8Array(await f.arrayBuffer())
  const finish = (name: string, blob: Blob, extra = '') => { download(blob, name); setSaid(t('{name} saved', { name }) + extra); }
  /** Pages to save as pictures: the ones selected on the stage, or all of them when none are. */
  const jpgRefs = (id: string, n: number): PageRef[] => { const all = pagesOf(id, n); const on = [...new Set(marked)].filter((k) => k < all.length).sort((a, b) => a - b); return on.length ? on.map((k) => all[k]) : all }
  /** The chosen pages (turned, in order) as pictures: a zip, or one file for one page. */
  const renderPictures = async (info: PdfInfo, src: PdfSource, refs: PageRef[]) => {
    const files: { name: string; blob: Blob }[] = []
    const c = document.createElement('canvas')
    const ext = picOut === 'png' ? 'png' : 'jpg'
    for (let k = 0; k < refs.length; k++) {
      setBusy(t('Page {n} of {total}…', { n: k + 1, total: refs.length }))
      await drawPage(info.doc, refs[k].page + 1, c, { scale: dpi / 72, turn: refs[k].turn })
      files.push({ name: refs.length === 1 ? `${base(src.file.name)}.${ext}` : `${base(src.file.name)}-page-${pad(refs[k].page + 1, info.numPages)}.${ext}`, blob: await canvasToBlob(c, MIME[picOut], picQuality) })
    }
    if (files.length === 1) finish(files[0].name, files[0].blob)
    else finish(`${base(src.file.name)} (${picOut === 'png' ? 'PNG' : 'JPG'} pages).zip`, await zipFiles(files), ' · ' + t('{n, plural, one {# picture} other {# pictures}}', { n: files.length }))
  }
  /** The PDF as it will be saved: joined or edited, then squeezed if Quality is below 100%. */
  const buildPdf = async (cancelled?: () => boolean): Promise<Uint8Array> => {
    let out: Uint8Array
    if (act === 'merge') {
      const parts: Part[] = []
      for (const s of ordered) {
        if (s.meta.kind.family === 'pdf') parts.push({ kind: 'pdf', bytes: await bytesOf(s.file) })
        else {
          parts.push(await pictureForPdf(pool, s.file, { alpha: s.meta.alpha })) // turned the right way up first, which a raw JPG embed would not do
        }
      }
      out = await mergeParts(parts, fit)
    } else out = await pickPages(await loadPdf(await bytesOf(sel!.file)), pagesOf(sel!.id, ready!.numPages))
    return squeezing ? (await shrinkPdf(out, quality, undefined, cancelled)).bytes : out
  }
  const buildKey = act === 'merge' || act === 'pages' ? JSON.stringify([act, sel?.id, ordered.map((o) => o.id), fit, sel ? edits[sel.id] : 0, quality]) : ''
  const buildRef = useRef(buildPdf); buildRef.current = buildPdf
  useEffect(() => {
    if (!buildKey || !squeezing || (act === 'pages' && !ready)) return
    const token = ++builtRun.current
    setBuilt((x) => ({ key: buildKey, status: 'working', bytes: x?.bytes }))
    const timer = window.setTimeout(() => {
      buildRef.current(() => builtRun.current !== token).then(
        (bytes) => { if (builtRun.current === token) setBuilt({ key: buildKey, status: 'done', bytes }) },
        (e: Error) => { if (builtRun.current === token) setBuilt({ key: buildKey, status: 'error', message: e.message }) },
      )
    }, 350)
    return () => window.clearTimeout(timer)
  }, [buildKey, squeezing, act, ready])
  const fresh = built?.key === buildKey && built.status === 'done' ? built.bytes : undefined
  const shrinking = squeezing && !!buildKey && built?.status !== 'error' && !fresh

  const make = async () => {
    setError(''); setSaid('')
    try {
      if (act === 'merge' || act === 'pages') {
        setBusy(squeezing ? t('Shrinking…') : act === 'merge' ? t('Joining…') : t('Saving…'))
        const out = fresh ?? await buildPdf()
        const edited = act === 'pages' && !!sel && !!edits[sel.id]
        const name = act === 'merge' ? (sources.length === 1 ? `${base(sources[0].file.name)}` : pdfs.length ? 'merged' : 'images') : base(sel!.file.name)
        finish(`${name}${squeezing ? ' (smaller)' : edited ? ' (edited)' : ''}.pdf`, new Blob([out as BlobPart], { type: 'application/pdf' }), ` · ${formatBytes(out.length)}`)
      } else if (act === 'split' && sel && pagesAsPictures && ready) {
        await renderPictures(ready, sel, groups[0]?.map((page) => ({ page, turn: 0 as Turn })) ?? [])
      } else if (act === 'split' && sel) {
        setBusy(t('Splitting…'))
        const src = await loadPdf(await bytesOf(sel.file))
        const files: { name: string; blob: Blob }[] = []
        for (const g of groups) {
          const out = await pickPages(src, g.map((page) => ({ page, turn: 0 })))
          files.push({ name: `${base(sel.file.name)} (${g.length > 1 ? 'pages ' : 'page '}${pagesLabel(g)}).pdf`, blob: new Blob([out as BlobPart], { type: 'application/pdf' }) })
        }
        if (files.length === 1) finish(files[0].name, files[0].blob)
        else finish(`${base(sel.file.name)} (split).zip`, await zipFiles(files), ' · ' + t('{n, plural, one {# file} other {# files}}', { n: files.length }))
      } else if (act === 'jpg' && sel && ready) {
        await renderPictures(ready, sel, jpgRefs(sel.id, ready.numPages))
      } else if (act === 'images' && sel) {
        const items = (found[sel.id]?.items ?? []).filter((f) => !skip.has(`${sel.id}:${f.id}`))
        const ext = picOut === 'png' ? 'png' : 'jpg'
        const files: { name: string; blob: Blob }[] = []
        for (let i = 0; i < items.length; i++) {
          setBusy(t('Picture {n} of {total}…', { n: i + 1, total: items.length }))
          let c = items[i].canvas
          if (picOut === 'jpeg') { c = document.createElement('canvas'); c.width = items[i].width; c.height = items[i].height; const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(items[i].canvas, 0, 0) }
          files.push({ name: `${base(sel.file.name)}-image-${pad(i + 1, items.length)}.${ext}`, blob: await canvasToBlob(c, MIME[picOut], picQuality) })
        }
        if (files.length === 1) finish(files[0].name, files[0].blob)
        else finish(`${base(sel.file.name)} (pictures).zip`, await zipFiles(files), ' · ' + t('{n, plural, one {# picture} other {# pictures}}', { n: files.length }))
      }
    } catch (e) { setError((e as Error).message || t('Something went wrong. Try again.')) }
    setBusy('')
  }

  // ---- what the button says, and whether it can be pressed ---------------------------------------------------------------
  const f = sel && found[sel.id]
  const picked = f ? f.items.filter((x) => !skip.has(`${sel!.id}:${x.id}`)).length : 0
  const locked = infoOf(sel?.id)?.status === 'error'
  let cta = dl('Download'), can = true
  if (act === 'merge') { cta = pdfs.length ? dl('Download one PDF') : dl('Download PDF'); can = sources.length > 0 }
  else if (act === 'pages') { const n = ready ? pagesOf(sel!.id, ready.numPages).length : 0; cta = n === total ? dl('Download PDF') : dl('Download {n, plural, one {# page} other {# pages}}', { n }); can = !!ready && n > 0 }
  else if (act === 'split') {
    can = groups.length > 0
    cta = !can ? (splitMode === 'cuts' ? t('Click between pages to cut') : t('Pick the pages to keep')) : splitMode === 'pick' ? (pagesAsPictures ? (picks.size === 1 ? dl('Download {format}', { format: picOut === 'png' ? 'PNG' : 'JPG' }) : dl('Download {n} pictures (.zip)', { n: picks.size })) : dl('Download {n, plural, one {# page} other {# pages}}', { n: picks.size })) : dl('Download {n} files (.zip)', { n: groups.length })
  }
  else if (act === 'jpg') { const n = ready ? jpgRefs(sel!.id, ready.numPages).length : 0; cta = n > 1 ? dl('Download {n} pictures (.zip)', { n }) : dl('Download {format}', { format: picOut === 'png' ? 'PNG' : 'JPG' }); can = !!ready && n > 0 }
  else if (act === 'images') { cta = picked > 1 ? dl('Download {n} pictures (.zip)', { n: picked }) : dl('Download picture'); can = picked > 0 }
  const needsOne = act !== 'merge'
  const stageStats = act === 'merge'
    ? (() => { const all = pdfs.map((p) => infoOf(p.id)); const pages = all.every((x) => x?.status === 'ready') ? all.reduce((n, x) => n + (x as { info: PdfInfo }).info.numPages, 0) + pics : undefined
      return <Stats id="merge"><Stat label={t('Files')}><b>{sources.length}</b><small>{t('{n, plural, one {file} other {files}}', { n: sources.length })}</small></Stat>{pages !== undefined && <Stat label={t('Pages')}><b>{pages}</b><small>{t('{n, plural, one {page} other {pages}} in all', { n: pages })}</small></Stat>}<Stat label={t('File size')}>{fresh ? <SizeChange before={sources.reduce((n, x) => n + x.file.size, 0)} after={fresh.length} /> : <SizeChange before={sources.reduce((n, x) => n + x.file.size, 0)} />}{shrinking && <span className="spin" role="status" aria-label={t('Shrinking')} />}</Stat></Stats> })()
    : sel && <Stats id={sel.id}>{ready && <Stat label={t('Pages')}><b>{ready.numPages} {ready.numPages === 1 ? 'page' : 'pages'}</b>{paper[sel.id] && <small>{paper[sel.id]}</small>}</Stat>}<Stat label={t('File size')}>{fresh && act === 'pages' && fresh.length < sel.file.size ? <SizeChange before={sel.file.size} after={fresh.length} /> : <SizeChange before={sel.file.size} />}{shrinking && <span className="spin" role="status" aria-label={t('Shrinking')} />}</Stat></Stats>
  const stageTitle = act === 'merge' ? (sources.length === 1 ? sources[0].file.name : t('Your files, in order')) : sel?.file.name ?? t('Your PDF')
  const switcher = pdfs.length > 0 && (
    <div className="seg" role="group" aria-label={t('View')}>
      {([['pages', multi ? t('Join') : single ? t('Page') : t('Pages')], ...(canSplit ? [['split', t('Split')]] : []), ['pictures', t('Pictures')]] as [View, string][]).map(([k, label]) => (
        <button key={k} type="button" aria-pressed={v === k} onClick={() => { setView(k); setSaid(''); setError('') }}>{label}</button>
      ))}
    </div>
  )
  const stripItems = sources.map((s): StageItem => { const inf = infoOf(s.id); return { id: s.id, name: s.file.name, size: s.file.size, meta: s.meta, preview: thumbs[s.id] ? ({ url: thumbs[s.id] } as StageItem['preview']) : undefined, status: 'idle', note: inf?.status === 'ready' ? t('{n, plural, one {# page} other {# pages}}', { n: inf.info.numPages }) : undefined } })
  const barProps = {
    // Joining lists its own files on the stage, so there is nothing to switch between.
    items: act === 'merge' ? [] : stripItems, selected: needsOne ? sel?.id ?? '' : '',
    onSelect: (id: string) => { if (needsOne && sources.find((x) => x.id === id)?.meta.kind.family === 'pdf') { setSelId(id); setMarked([]) } },
    onRemove, onAdd,
    extra: <>
    </>,
  }
  const one = (_title: string, body: React.ReactNode) => <StageFrame top={<FileBar {...barProps} title={stageTitle} stats={stageStats} aside={switcher || undefined} />}>{body}</StageFrame>
  const wait = <p className="loading"><span className="spin" aria-hidden="true" /> {t('Reading your PDF…')}</p>

  let stage: React.ReactNode
  if (act === 'merge') {
    stage = one(sources.length === 1 ? t('Your file') : t('Your files, in order'), (
      <ol className="merge-list">
        {ordered.map((s, i) => {
          const inf = infoOf(s.id)
          return (
            <li key={s.id} className={`merge-item${drag.over === i ? ' over' : ''}`} {...drag.item(i)}>
              <span className="merge-n">{i + 1}</span>
              <span className="merge-thumb">
                {inf?.status === 'ready' ? <PageThumb info={inf.info} n={1} width={90} /> : s.meta.kind.family === 'image' ? <PicThumb file={s.file} format={s.meta.kind.format} /> : <span className="spin" aria-hidden="true" />}
              </span>
              <span className="merge-text"><b title={s.file.name}>{s.file.name}</b><small><FormatPill format={s.meta.kind.format} size="sm" /> {inf?.status === 'ready' ? t('{n, plural, one {# page} other {# pages}}', { n: inf.info.numPages }) : inf?.status === 'error' ? inf.message : s.meta.kind.family === 'image' ? t('{n, plural, one {# page} other {# pages}}', { n: 1 }) : ''}</small></span>
              <span className="merge-act">
                {i > 0 && <IconButton label={t('Move {name} up', { name: s.file.name })} onClick={() => setOrder(moved(ordered.map((x) => x.id), i, i - 1))}>↑</IconButton>}
                {i < ordered.length - 1 && <IconButton label={t('Move {name} down', { name: s.file.name })} onClick={() => setOrder(moved(ordered.map((x) => x.id), i, i + 1))}>↓</IconButton>}
                <IconButton label={t('Remove {name}', { name: s.file.name })} onClick={() => onRemove(s.id)}>×</IconButton>
              </span>
            </li>
          )
        })}
      </ol>
    ))
  } else if (!sel) stage = null
  else if (locked) stage = one(t('This PDF can’t be opened'), <p className="warn-note">{(selInfo as { message: string }).message}</p>)
  else if (!ready) stage = one(t('Your pages'), wait)
  else if (act === 'pages' || act === 'jpg') {
    const refs = pagesOf(sel.id, ready.numPages)
    const set = (next: PageRef[], keep: number[]) => { setEdits((e) => ({ ...e, [sel.id]: next })); setMarked(keep) }
    const on = single ? [0] : marked.filter((k) => k < refs.length)
    const one1 = on.length === 1 ? on[0] : null
    const r = one1 === null ? undefined : refs[one1]
    const turn = (by: 90 | -90) => set(refs.map((x, k) => (on.includes(k) ? { ...x, turn: addTurn(x.turn, by) } : x)), on)
    const changed = !!edits[sel.id]
    const tools = [
      { label: t('Left'), title: t('Turn left'), icon: 'left' as const, disabled: !on.length, onClick: () => turn(-90) },
      { label: t('Right'), title: t('Turn right'), icon: 'right' as const, disabled: !on.length, onClick: () => turn(90) },
      ...(single ? [] : [
        { label: t('Move left'), iconOnly: true, title: t('Move left'), icon: 'earlier' as const, disabled: one1 === null || one1 === 0, onClick: () => { if (one1 !== null) set(moved(refs, one1, one1 - 1), [one1 - 1]) } },
        { label: t('Move right'), iconOnly: true, title: t('Move right'), icon: 'later' as const, disabled: one1 === null || one1 === refs.length - 1, onClick: () => { if (one1 !== null) set(moved(refs, one1, one1 + 1), [one1 + 1]) } },
        { label: t('Delete'), title: on.length > 1 ? t('Delete these pages') : t('Delete this page'), icon: 'trash' as const, disabled: !on.length, onClick: () => set(refs.filter((_, k) => !on.includes(k)), []) },
      ]),
      { label: t('Reset'), title: t('Undo all changes'), icon: 'reset' as const, disabled: !changed, onClick: () => { setEdits((e) => { const n = { ...e }; delete n[sel.id]; return n }); setMarked([]) } },
    ]
    stage = one('', (<>
      {single ? (
        <div className="canvas"><PageThumb info={ready} n={1} turn={r?.turn ?? 0} width={900} /></div>
      ) : refs.length === 0 ? <p className="warn-note">{t('Every page is deleted. Press Reset to put them back.')}</p> : (
        <ol className="pgrid" style={gridStyle}>
          {refs.map((x, i) => (
            <li key={x.page} className={`pg sel${on.includes(i) ? ' on' : ''}${drag.over === i ? ' over' : ''}`} {...drag.item(i)}>
              <button type="button" aria-pressed={on.includes(i)} aria-label={x.turn ? t('Page {n}, turned {deg} degrees', { n: i + 1, deg: x.turn }) : t('Page {n}', { n: i + 1 })} onClick={(e) => setMarked(clickPick(i, e, on))}>
                <PageThumb info={ready} n={x.page + 1} turn={x.turn} width={pw} boxed />
                <span className="pg-bar"><b className="tnum">{i + 1}</b>{x.turn ? <i className="pg-part">{t('Turned')}</i> : null}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="crop-tools pg-tools">
        {single ? <span /> : (
          <span className="pg-count tnum">{on.length ? t('{n} selected', { n: on.length }) : t('{n, plural, one {# page} other {# pages}}', { n: refs.length })}
            {on.length < refs.length && <button type="button" className="link" onClick={() => setMarked(refs.map((_, k) => k))}>{t('Select all')}</button>}
            {on.length > 0 && <button type="button" className="link" onClick={() => setMarked([])}>{t('Clear')}</button>}
          </span>
        )}
        <ToolGroup label={t('Page tools')} tools={tools} />
      </div>
    </>))
  } else if (act === 'split') {
    stage = one(splitMode === 'cuts' ? t('Where to cut') : t('Pick the pages to keep'), (<>
      <ol className="pgrid" style={gridStyle}>
        {Array.from({ length: total }, (_, p) => {
          const part = partOf.get(p), on = picks.has(p)
          return splitMode === 'cuts' ? (
            <li key={p} className={`pg ro${part === undefined ? '' : ' part'}`} style={part === undefined ? undefined : tone(part)}>
              <PageThumb info={ready} n={p + 1} width={pw} boxed />
              <span className="pg-bar"><b className="tnum">{p + 1}</b>{part !== undefined && <i className="pg-part">{t('Part {n}', { n: part + 1 })}</i>}</span>
              {p < total - 1 && <button type="button" className={`cut${cuts.has(p) ? ' on' : ''}`} aria-pressed={cuts.has(p)} aria-label={t('Cut between page {a} and {b}', { a: p + 1, b: p + 2 })} title={t('Cut here')} onClick={() => setCuts(toggle(cuts, p))}><i aria-hidden="true">✂</i></button>}
            </li>
          ) : (
            <li key={p} className={`pg pick${on ? ' on' : ''}`}>
              <button type="button" aria-pressed={on} aria-label={t('Page {n}', { n: p + 1 })} onClick={(e) => setPicks(clickPick(p, e, [...picks], true))}>
                <PageThumb info={ready} n={p + 1} width={pw} boxed />
                <span className="pg-bar"><b className="tnum">{p + 1}</b></span>
                <span className="tick" aria-hidden="true">{on ? '✓' : ''}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </>))
  } else {
    const items = f?.items ?? []
    stage = one(t('Pictures inside this PDF'), (<>
      {f && !f.done && <p className="loading"><span className="spin" aria-hidden="true" /> {t('Looking at page {n} of {total}…', { n: f.page, total: ready.numPages })}</p>}
      {f?.done && items.length === 0 && <p className="warn-note">{t('No pictures found. This PDF may only have text and drawings. “JPG” saves its pages as pictures instead.')}</p>}
      <ul className="found">
        {items.map((it) => {
          const key = `${sel.id}:${it.id}`, on = !skip.has(key)
          return (
            <li key={it.id} className={on ? 'on' : ''}>
              <button type="button" aria-pressed={on} aria-label={t('Picture from page {page}, {w} by {h}', { page: it.page, w: it.width, h: it.height })} onClick={() => setSkip((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n })}>
                <CanvasView canvas={it.canvas} />
                <small>{t('Page {n}', { n: it.page })} · {it.width} × {it.height}</small>
                <span className="tick" aria-hidden="true">{on ? '✓' : ''}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </>))
  }

  return (
    <main className="bench">
      <BenchCrumb skipped={skipped} />
      <p className="sr-only" aria-live="polite">{busy || said || error}</p>
      <div className="bench-grid">
        <div className="stage-col">
          {stage}
          <DownloadBar summary={busy ? <span className="dl-wait"><span className="spin" aria-hidden="true" />{busy}</span> : said || (act === 'merge' ? t('{n, plural, one {# file} other {# files}}', { n: sources.length }) : sel ? `${formatBytes(sel.file.size)}${ready ? ` · ${t('{n, plural, one {# page} other {# pages}}', { n: ready.numPages })}` : ''}` : '')} label={busy || cta} disabled={!can || !!busy || locked} onClick={make}
            note={error ? <p className="warn-note" role="alert">{error}</p> : undefined} />
        </div>
        <Panel>
          {showFormat && (
            <Step title={t('Format')} hint={v === 'pictures' && f && f.items.length > 1 ? <button type="button" className="link" onClick={() => setSkip((s) => { const n = new Set(s); const all = f.items.every((x) => !n.has(`${sel!.id}:${x.id}`)); f.items.forEach((x) => (all ? n.add(`${sel!.id}:${x.id}`) : n.delete(`${sel!.id}:${x.id}`))); return n })}>{picked === f.items.length ? t('Select none') : t('Select all')}</button> : undefined}>
              <Segmented label={t('Format')} options={[
                ...(v === 'pictures' ? [] : [{ value: 'pdf' as Out, label: 'PDF', tone: formatTone('pdf') }]),
                { value: 'jpeg' as Out, label: 'JPG', tone: formatTone('jpeg') },
                { value: 'png' as Out, label: 'PNG', tone: formatTone('png') },
              ]} value={v === 'pictures' ? picOut : out} onChange={(x) => { setOut(x); setSaid(''); setError('') }} />
            </Step>
          )}

          {(act === 'merge' && pics > 0) || splitting || pagesAsPictures || act === 'images' || act === 'pages' || act === 'merge' ? (
            <Step title={t('Adjust')}>
              <div className="adj">
                {act === 'merge' && pics > 0 && (
                  <div className="fld"><span className="fld-row"><span>{t('Page size')}</span></span>
                    <Segmented label={t('Page size')} options={PAGE_FITS} value={fit} onChange={setFit} /></div>
                )}
                {splitting && (
                  <div className="fld"><span className="fld-row"><span>{t('Pages')}</span></span>
                    <Segmented label={t('Pages')} options={[{ value: 'cuts', label: t('Cut into parts') }, { value: 'pick', label: t('Pick pages') }]} value={how} onChange={setHow} /></div>
                )}
                {splitting && splitMode === 'cuts' && (<>
                  <div className="quick" role="group" aria-label={t('Shortcuts')}>
                    <button type="button" onClick={() => setCuts(cutsEvery(1, total))}>{t('Every page')}</button>
                    {total > 3 && <button type="button" onClick={() => setCuts([Math.ceil(total / 2) - 1])}>{t('In half')}</button>}
                    {[2, 5, 10].filter((n) => total > n).map((n) => <button key={n} type="button" onClick={() => setCuts(cutsEvery(n, total))}>{t('Every {n}', { n })}</button>)}
                    {cuts.size > 0 && <button type="button" className="quiet" onClick={() => setCuts([])}>{t('Clear')}</button>}
                  </div>
                  {groups.length > 0 && (
                    <ol className="parts">
                      {groups.map((g, i) => <li key={i} style={tone(i)}><i className="dot" aria-hidden="true" /><b>{t('Part {n}', { n: i + 1 })}</b><span>{t('{n, plural, one {page} other {pages}}', { n: g.length })} {pagesLabel(g)}</span></li>)}
                    </ol>
                  )}
                </>)}
                {splitting && splitMode === 'pick' && (<>
                  <div className="quick" role="group" aria-label={t('Shortcuts')}>
                    <button type="button" onClick={() => setPicks(Array.from({ length: total }, (_, i) => i))}>{t('All')}</button>
                    {total > 2 && <button type="button" onClick={() => setPicks(Array.from({ length: total }, (_, i) => i).filter((i) => i % 2 === 0))}>{t('Odd')}</button>}
                    {total > 2 && <button type="button" onClick={() => setPicks(Array.from({ length: total }, (_, i) => i).filter((i) => i % 2 === 1))}>{t('Even')}</button>}
                    {picks.size > 0 && <button type="button" className="quiet" onClick={() => setPicks([])}>{t('None')}</button>}
                  </div>
                  {total > 6 && (
                    <label className="fld"><span className="fld-row"><span>{t('Page numbers')}</span></span>
                      <input className="txt" value={typed} placeholder="1-3, 5, 8-" aria-invalid={!!typedErr} onChange={(e) => applyTyped(e.target.value)} />
                      {typedErr && <small className="err">{typedErr}</small>}</label>
                  )}
                </>)}
                {(act === 'pages' || act === 'merge') && (
                  <div className="fld"><span className="fld-row"><span>{t('Quality')} <b className="tnum">{quality >= 0.99 ? t('Original') : `${Math.round(quality * 100)}%`}</b></span>
                  </span>
                    <Slider value={quality} min={0.1} max={1} step={0.01} snap={0.02} marks={QUALITY_MARKS} label={t('Quality')} valueText={t('{n} percent', { n: Math.round(quality * 100) })} onChange={setQuality} /></div>
                )}
                {(pagesAsPictures || act === 'images') && picOut === 'jpeg' && (
                  <div className="fld"><span className="fld-row"><span>{t('Quality')} <b className="tnum">{Math.round(picQuality * 100)}%</b></span></span>
                    <Slider value={picQuality} min={0.1} max={1} step={0.01} snap={0.02} marks={QUALITY_MARKS} label={t('Quality')} valueText={t('{n} percent', { n: Math.round(picQuality * 100) })} onChange={setPicQuality} /></div>
                )}
                {pagesAsPictures && (
                  <div className="fld"><span className="fld-row"><span>{t('Size')} <b className="tnum">{t('{n} dpi', { n: dpi })}</b></span></span>
                    <Slider value={dpi} min={50} max={300} step={1} snap={6} marks={DPI_MARKS} label={t('Size')} valueText={t('{n} dots per inch', { n: dpi })} onChange={setDpi} /></div>
                )}
              </div>
            </Step>
          ) : null}

        </Panel>
      </div>
    </main>
  )
}

function PicThumb({ file, format }: { file: File; format: string }) {
  const [url, setUrl] = useState<string>()
  const [bad, setBad] = useState(false)
  useEffect(() => { const u = URL.createObjectURL(file); setUrl(u); return () => URL.revokeObjectURL(u) }, [file])
  return bad || !url ? <b className="merge-fmt">{formatName(format)}</b> : <img src={url} alt="" onError={() => setBad(true)} />
}

