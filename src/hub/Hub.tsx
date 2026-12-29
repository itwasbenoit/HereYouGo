import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { download, zipFiles } from '../lib/files.ts'
import { clearHistory, listHistory, makeThumb, putHistory, removeHistory, type HistoryRecord } from '../lib/history.ts'
import { loadPrefs, savePrefs } from '../lib/prefs.ts'
import { formatName } from '../lib/kinds.ts'
import { readMeta, type FileMeta } from '../lib/metadata.ts'
import { groupId, planGroups, recommendFor, warningsFor, type Action, type Capabilities, type Group } from '../lib/planner.ts'
import { GROUPS, TOOLS, type ToolDef } from '../tools/registry.ts'
import type { ConvertOptions } from '../tools/image-convert/convert.ts'
import { acceptAttr, outputName, type OutputFormat } from '../tools/image-convert/formats.ts'
import { ConvertPool } from '../tools/image-convert/runner.ts'
import { probeCaps } from './caps.ts'
import { DownloadBar } from './DownloadBar.tsx'
import { Choose, Panel, Step } from './Panel.tsx'
import { FormatPicker } from './FormatPicker.tsx'
import { Stage, type StageItem } from './Stage.tsx'
import { makePreview, type Preview } from './preview.ts'
import { DragOverlay, DropArea } from './DropArea.tsx'
import { filesFromClipboard, readDropped } from './dropped.ts'
import { handleFor } from './handles.ts'
import { History } from './History.tsx'
import { isResized } from '../tools/image-convert/size.ts'
import { editedSize, isEdited, type Edit } from '../tools/image-convert/edit.ts'
import { ColoursField, QUALITY_MARKS, SizeField } from './Fields.tsx'
import { SizeChange, Slider } from '../ui/index.ts'
import { PrivacyPill } from './Privacy.tsx'

const GifBench = lazy(() => import('./GifBench.tsx').then((m) => ({ default: m.GifBench })))
const MediaBench = lazy(() => import('./MediaBench.tsx').then((m) => ({ default: m.MediaBench })))
const PdfBench = lazy(() => import('./PdfBench.tsx').then((m) => ({ default: m.PdfBench })))

type Choice = OutputFormat | 'auto'
interface Out { blob: Blob; url: string; name: string; w: number; h: number; decoder: 'native' | 'wasm'; same?: boolean }
interface Job { to: OutputFormat; status: 'working' | 'done' | 'error'; out?: Out; error?: string }
interface Item { id: string; file: File; /** turn and crop, set on the crop screen */ edit?: Edit; meta?: FileMeta; job?: Job; /** undefined = not tried yet, null = nothing to show */ preview?: Preview | null; /** a choice to apply as soon as the file is understood ('Convert again') */ want?: Choice; histId?: string }

let seq = 0
/** Width and height the way the picture looks on screen. The preview is always turned the right way up, the file's own numbers may not be. */
const orientedDims = (it: Item): [number, number] | undefined => it.preview ? [it.preview.width, it.preview.height] : it.meta?.width && it.meta.height ? [it.meta.width, it.meta.height] : undefined
const TO_NAME: Record<OutputFormat, string> = { jpeg: 'JPG', png: 'PNG', webp: 'WebP' }

export function Hub({ tool }: { tool?: ToolDef }) {
  const pool = useRef<ConvertPool>(null as unknown as ConvertPool)
  pool.current ??= new ConvertPool()
  const [caps, setCaps] = useState<Capabilities | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [chosen, setChosen] = useState<Record<string, Choice>>({})
  const [prefs] = useState(loadPrefs)
  const [opts, setOpts] = useState<Omit<ConvertOptions, 'to'>>(() => { const p = loadPrefs(); return { quality: p.quality, background: p.background, maxEdge: p.maxEdge, colors: 0 } })
  const [recent, setRecent] = useState<HistoryRecord[]>([])
  const [again, setAgain] = useState<string | undefined>()
  const againInput = useRef<HTMLInputElement>(null)
  const wantRef = useRef<Choice | undefined>(undefined)
  const [selected, setSelected] = useState<string | null>(null)
  const [dragging, setDragging] = useState(0)
  const [status, setStatus] = useState('')
  /** the person asked to put pictures in a PDF */
  const [pdfMode, setPdfMode] = useState(false)
  /** the person picked 'video to GIF' */
  const [gifMode, setGifMode] = useState(false)
  /** the person picked a video or sound action: what it starts with */
  const [mediaMode, setMediaMode] = useState<ToolDef['media'] | null>(null)
  const optsRef = useRef(opts); optsRef.current = opts
  const itemsRef = useRef<Item[]>([]); itemsRef.current = items
  const chosenRef = useRef<Record<string, Choice>>({}); chosenRef.current = chosen
  const liveTimer = useRef<number | undefined>(undefined)
  const previewing = useRef(false)
  const [view, setView] = useState<'new' | 'original'>('original')
  const capsRef = useRef<Capabilities | null>(null); capsRef.current = caps
  const runs = useRef(new Map<string, number>())
  const urls = useRef(new Set<string>())

  useEffect(() => { void probeCaps().then(setCaps); void listHistory().then(setRecent) }, [])
  useEffect(() => { savePrefs({ ...prefs, ...opts }) }, [prefs, opts])
  useEffect(() => { const u = urls.current; return () => u.forEach((x) => URL.revokeObjectURL(x)) }, [])

  // ---- adding files -------------------------------------------------------------------------------------------------
  const addFiles = useCallback((files: File[], want?: Choice) => {
    if (!files.length) return
    const fresh = files.map((file) => ({ id: `f${++seq}`, file, want }))
    setItems((xs) => [...xs, ...fresh])
    setStatus(`${files.length} ${files.length === 1 ? 'file' : 'files'} added`)
    for (const f of fresh) void readMeta(f.file).then((meta) => setItems((xs) => xs.map((x) => (x.id === f.id ? { ...x, meta } : x))))
  }, [])

  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => { if (hasFiles(e)) { depth++; setDragging(Math.max(1, e.dataTransfer?.items.length ?? 1)) } }
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault() }
    const leave = (e: DragEvent) => { if (hasFiles(e) && --depth <= 0) { depth = 0; setDragging(0) } }
    const drop = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; setDragging(0); if (e.dataTransfer) void readDropped(e.dataTransfer).then(addFiles) }
    const paste = (e: ClipboardEvent) => { const f = filesFromClipboard(e); if (f.length) { e.preventDefault(); addFiles(f) } }
    window.addEventListener('dragenter', enter); window.addEventListener('dragover', over); window.addEventListener('dragleave', leave); window.addEventListener('drop', drop); window.addEventListener('paste', paste)
    return () => { window.removeEventListener('dragenter', enter); window.removeEventListener('dragover', over); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); window.removeEventListener('paste', paste) }
  }, [addFiles])

  // PDFs, and pictures on their way into a PDF, get their own workbench.
  const showPdf = pdfMode || tool?.engine === 'pdf' || items.some((i) => i.meta?.kind.family === 'pdf')
  const pdfSources = items.filter((i): i is Item & { meta: FileMeta } => !!i.meta && (i.meta.kind.family === 'pdf' || i.meta.kind.family === 'image'))

  // Videos and sound open straight into their workbench, like photos and PDFs: preview, edit, then the format at the end.
  // A GIF or media tool page, or a pick from the choices (a mixed drop), opens its workbench too.
  const videoSources = items.filter((i): i is Item & { meta: FileMeta } => i.meta?.kind.family === 'video')
  const mediaSources = items.filter((i): i is Item & { meta: FileMeta } => i.meta?.kind.family === 'video' || i.meta?.kind.family === 'audio')
  const onlyMedia = items.length > 0 && items.every((i) => i.meta?.kind.family === 'video' || i.meta?.kind.family === 'audio')
  const showGif = !showPdf && videoSources.length > 0 && !!caps?.videoDecode && !mediaMode && (gifMode || tool?.engine === 'video-gif')
  const showMedia = !showPdf && !showGif && mediaSources.length > 0 && (!!mediaMode || tool?.engine === 'media' || onlyMedia)
  const mediaStart = mediaMode ?? tool?.media

  // ---- planning -----------------------------------------------------------------------------------------------------
  const groups = useMemo<Group[]>(() => (caps ? planGroups(items.filter((i) => i.meta).map((i) => ({ id: i.id, meta: i.meta! })), caps) : []), [items, caps])

  // ---- remembering --------------------------------------------------------------------------------------------------
  const histIds = useRef(new Map<string, string>())
  const record = useCallback(async (id: string, file: File, meta: FileMeta, to: OutputFormat, out: Out) => {
    const hid = histIds.current.get(id) ?? crypto.randomUUID(); histIds.current.set(id, hid)
    const rec: HistoryRecord = { id: hid, name: file.name, outName: out.name, from: meta.kind.format, to, inBytes: file.size, outBytes: out.blob.size, width: out.w, height: out.h, at: Date.now(), quality: optsRef.current.quality, thumb: await makeThumb(out.blob), handle: handleFor(file) }
    await putHistory(rec)
    setRecent(await listHistory())
  }, [])
  const dropRecent = async (id: string) => { await removeHistory(id); setRecent(await listHistory()) }
  const wipeRecent = async () => { await clearHistory(); setRecent([]) }
  const handleFailed = useRef(new Set<string>())
  const reconvert = async (r: HistoryRecord) => {
    wantRef.current = r.to as Choice
    setAgain(undefined)
    if (r.handle && !handleFailed.current.has(r.id)) {
      try {
        const h = r.handle as FileSystemFileHandle & { requestPermission?: (o: { mode: 'read' }) => Promise<PermissionState> }
        if ((await h.requestPermission?.({ mode: 'read' })) === 'granted') { addFiles([await h.getFile()], r.to as Choice); return }
      } catch { /* the original moved or access was refused: ask for it instead */ }
      handleFailed.current.add(r.id)
      setAgain(`We couldn't open ${r.name} from where it was. Choose it again to convert it the same way.`)
      return
    }
    setAgain(`Choose ${r.name} again to convert it the same way.`)
    againInput.current?.click()
  }

  // ---- running ------------------------------------------------------------------------------------------------------
  const run = useCallback((id: string, file: File, meta: FileMeta, choice: Choice) => {
    const to: OutputFormat = choice === 'auto' ? recommendFor(meta, capsRef.current ?? { webpEncode: true, videoDecode: false }) : choice
    const edit = itemsRef.current.find((x) => x.id === id)?.edit
    const token = (runs.current.get(id) ?? 0) + 1
    runs.current.set(id, token)
    const swap = (job: Job) => setItems((xs) => xs.map((x) => { if (x.id !== id) return x; if (x.job?.out && job.out?.url !== x.job.out.url) { URL.revokeObjectURL(x.job.out.url); urls.current.delete(x.job.out.url) } return { ...x, job } }))
    // Same format in and out ("Smaller JPG", "Smaller PNG"): the file is squeezed again. A PNG is squeezed by using fewer colours.
    const sameFormat = meta.kind.family === 'image' && meta.kind.format === to
    const colors = to === 'png' ? (sameFormat ? optsRef.current.colors || 256 : optsRef.current.colors) : 0
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, job: { to, status: 'working', out: x.job?.out } } : x)))
    pool.current.run(file, { ...optsRef.current, colors, to, rotate: edit?.rotate, crop: edit?.crop }).then(
      (r) => {
        if (runs.current.get(id) !== token) return
        // Squeezing a file that was already small can make it bigger. Then the original is the better answer.
        if (sameFormat && !isResized(optsRef.current) && !isEdited(edit) && r.blob.size >= file.size) {
          const orig = URL.createObjectURL(file); urls.current.add(orig)
          swap({ to, status: 'done', out: { blob: file, url: orig, name: file.name, w: r.width, h: r.height, decoder: r.decoder, same: true } })
          return
        }
        const url = URL.createObjectURL(r.blob); urls.current.add(url)
        const out: Out = { blob: r.blob, url, name: outputName(file.name, to), w: r.width, h: r.height, decoder: r.decoder }
        swap({ to, status: 'done', out })
        void record(id, file, meta, to, out)
      },
      (e: Error) => { if (runs.current.get(id) === token) setItems((xs) => xs.map((x) => (x.id === id ? { ...x, job: { to, status: 'error', error: e.message } } : x))) },
    )
  }, [])

  // Tool pages (heic-to-jpg, ...) pick their action as soon as matching files arrive.
  useEffect(() => {
    if (!tool?.to || !tool.from) return
    const next: Record<string, Choice> = {}
    for (const g of groups) if (g.kind.family === 'image' && g.formats.every((f) => tool.from!.includes(f as never)) && !(g.id in chosen)) next[g.id] = tool.to
    if (Object.keys(next).length) setChosen((c) => ({ ...c, ...next }))
  }, [groups, tool, chosen])

  // 'Convert again' brings its own choice with it.
  useEffect(() => {
    const next: Record<string, Choice> = {}
    for (const it of items) if (it.meta && it.want && !(groupId(it.meta.kind) in chosen)) next[groupId(it.meta.kind)] = it.want
    if (Object.keys(next).length) setChosen((c) => ({ ...next, ...c }))
  }, [items, chosen])

  // Show each picture before converting it: the open one first, then the rest, one at a time.
  const selId = selected ?? items[0]?.id
  useEffect(() => {
    if (previewing.current || showPdf) return
    const next = [items.find((i) => i.id === selId), ...items].find((i) => i && i.meta?.kind.family === 'image' && i.preview === undefined)
    if (!next) return
    previewing.current = true
    void makePreview(next.file, next.meta!.kind.format === 'heic', !!next.meta!.alpha, pool.current).then((p) => {
      if (p) urls.current.add(p.url)
      previewing.current = false
      setItems((xs) => xs.map((x) => (x.id === next.id ? { ...x, preview: p } : x)))
    })
  }, [items, selId, showPdf])

  // Any file in a chosen group that has not started yet (including ones added later) starts now.
  useEffect(() => {
    for (const it of items) {
      if (!it.meta || it.job) continue
      const to = chosen[groupId(it.meta.kind)]
      if (to) run(it.id, it.file, it.meta, to)
    }
  }, [items, chosen, run])

  // Images get a smart default the moment they are understood, so there is something to look at and adjust straight away.
  useEffect(() => {
    if (showPdf) return
    const next: Record<string, Choice> = {}
    for (const g of groups) {
      if (g.kind.family !== 'image' || g.id in chosen) continue
      const a = g.actions.find((x) => x.recommended && x.to) ?? g.actions.find((x) => x.status === 'ready' && x.to)
      if (a?.to) next[g.id] = a.to
    }
    if (Object.keys(next).length) setChosen((c) => ({ ...next, ...c }))
  }, [groups, chosen, showPdf])

  /** Switching format re-runs every file of that kind with the new target. */
  const switchTo = (g: Group, to: Choice) => {
    setChosen((c) => ({ ...c, [g.id]: to }))
    for (const i of items) if (i.meta && groupId(i.meta.kind) === g.id && i.job) run(i.id, i.file, i.meta, to)
  }
  const pick = (g: Group, a: Action) => { if (a.bench === 'gif') setGifMode(true); else if (a.bench === 'media' && a.media) setMediaMode(a.media); else if (a.to) setChosen((c) => ({ ...c, [g.id]: a.to as Choice })) }
  const change = (g: Group) => {
    setChosen((c) => { const n = { ...c }; delete n[g.id]; return n })
    for (const id of g.fileIds) runs.current.set(id, (runs.current.get(id) ?? 0) + 1)
    setItems((xs) => xs.map((x) => { if (!g.fileIds.includes(x.id)) return x; if (x.job?.out) { URL.revokeObjectURL(x.job.out.url); urls.current.delete(x.job.out.url) } return { ...x, job: undefined } }))
  }
  // Dragging the slider only marks the settings as changed. We convert once it has been still for a moment, or the moment
  // the person lets go. Converting at every pixel of the drag would burn battery for pictures nobody looks at.
  const dirty = useRef(false)
  const rerunAll = () => {
    window.clearTimeout(liveTimer.current); dirty.current = false
    // the picture on screen first, then the rest
    ;[...items].sort((x, y) => +(y.id === selId) - +(x.id === selId)).forEach((i) => { const c = i.meta && chosen[groupId(i.meta.kind)]; if (i.job && i.meta && c) run(i.id, i.file, i.meta, c) })
  }
  const setOpt = (patch: Partial<Omit<ConvertOptions, 'to'>>, now: boolean) => { optsRef.current = { ...optsRef.current, ...patch }; setOpts((o) => ({ ...o, ...patch })); if (now) rerunAll(); else live() }
  const rerunRef = useRef(rerunAll); rerunRef.current = rerunAll
  const live = () => { dirty.current = true; window.clearTimeout(liveTimer.current); liveTimer.current = window.setTimeout(() => rerunRef.current(), 450) }
  /** On release: convert now, but only if something actually changed since the last conversion. */
  const settle = () => { if (dirty.current) rerunAll() }
  const clearAll = () => {
    urls.current.forEach((u) => URL.revokeObjectURL(u)); urls.current.clear(); runs.current.clear()
    setItems([]); setChosen({}); setSelected(null); setPdfMode(false); setGifMode(false); setMediaMode(null); setStatus('Cleared')
  }
  /** Keep a turn or crop for one file and convert it again with it. */
  const setEdit = (id: string, edit: Edit | undefined) => {
    itemsRef.current = itemsRef.current.map((x) => (x.id === id ? { ...x, edit } : x))
    setItems(itemsRef.current)
    const it = itemsRef.current.find((x) => x.id === id), c = it?.meta && chosenRef.current[groupId(it.meta.kind)]
    if (it?.meta && c && it.job) run(it.id, it.file, it.meta, c)
  }
  const remove = (id: string) => {
    if (itemsRef.current.length <= 1) return clearAll() // the last one: back to a clean drop screen with a fresh smart default
    const gone = itemsRef.current.find((x) => x.id === id)
    if (gone?.job?.out) { URL.revokeObjectURL(gone.job.out.url); urls.current.delete(gone.job.out.url) }
    setItems((xs) => xs.filter((x) => x.id !== id))
  }

  // ---- derived ------------------------------------------------------------------------------------------------------
  const done = items.filter((i) => i.job?.status === 'done')
  const working = items.filter((i) => i.job?.status === 'working').length
  const hasJobs = items.some((i) => i.job)
  const jobTargets = new Set(items.map((i) => i.job?.to).filter(Boolean))
  const anyAlpha = items.some((i) => i.meta?.alpha)
  const sel = items.find((i) => i.id === selId)
  const hasGps = items.some((i) => i.meta?.gps), hasCamera = items.some((i) => i.meta?.make || i.meta?.model || i.meta?.taken)
  const privateCount = items.filter((i) => i.meta?.gps || i.meta?.make || i.meta?.model || i.meta?.taken).length
  const before = done.reduce((n, i) => n + i.file.size, 0)
  const after = done.reduce((n, i) => n + (i.job?.out?.blob.size ?? 0), 0)
  const downloadAll = async () => download(await zipFiles(done.map((i) => ({ name: i.job!.out!.name, blob: i.job!.out!.blob }))), 'hereyougo-files.zip')

  const toStage = (it: Item): StageItem => ({
    id: it.id, name: it.file.name, size: it.file.size, meta: it.meta, preview: it.preview,
    edit: it.edit, dims: orientedDims(it),
    out: it.job?.out && { url: it.job.out.url, name: it.job.out.name, w: it.job.out.w, h: it.job.out.h, size: it.job.out.blob.size, same: it.job.out.same },
    status: it.job?.status === 'done' ? 'done' : it.job?.status === 'working' ? 'working' : it.job?.status === 'error' ? 'error' : 'idle',
    to: it.job ? TO_NAME[it.job.to] : undefined,
  })
  const stageItems = items.map(toStage)
  const warns = sel?.meta && sel.job ? warningsFor(sel.meta, sel.job.to) : []
  const empty = items.length === 0
  const title = tool && empty ? (tool.engine === 'video-gif' ? 'Drop your video here' : tool.engine === 'media' ? `Drop your ${tool.noun ?? 'video'} here` : tool.engine === 'pdf' && !tool.from ? 'Drop your PDF here' : `Drop your ${tool.from?.length === 1 ? formatName(tool.from[0]) : 'image'} files here`) : 'Drop anything.'
  const fullDims = sel && orientedDims(sel)
  const shownDims = fullDims && editedSize(fullDims[0], fullDims[1], sel?.edit)
  const selOut = sel?.job?.status === 'done' ? sel.job.out : undefined
  const hasLossy = jobTargets.has('jpeg') || jobTargets.has('webp')
  const imageChosen = groups.some((g) => g.kind.family === 'image' && chosen[g.id])

  return (
    <div className="wrap">
      <header className="top">
        <a className="logo" href="/"><span className="mark" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 5v18m-7-7 7 7 7-7" /><path d="M6 25v6a3 3 0 0 0 3 3h22a3 3 0 0 0 3-3v-6" /></svg></span>HereYouGo</a>
        <nav aria-label="Sections">
          <a className="on" href="/" aria-current="page">Drop</a>
          {Object.entries(GROUPS).map(([k, label]) => <a key={k} href={`/#${k}`}>{label}</a>)}
        </nav>
        <PrivacyPill />
      </header>

      <p className="sr-only" aria-live="polite">{status}</p>
      <input ref={againInput} className="sr-only" tabIndex={-1} type="file" accept={acceptAttr()} onChange={(e) => { addFiles([...(e.target.files ?? [])], wantRef.current); e.target.value = '' }} aria-hidden="true" />
      {!empty && <h1 className="sr-only">{tool?.h1 ?? 'Your files'}</h1>}

      {empty ? (
        <main className="empty">
          {tool && <div className="hero"><h1>{tool.h1}</h1><p>{tool.description}</p></div>}
          <DropArea big title={title} sub={tool ? 'Your files never leave your device. Nothing is uploaded.' : 'Photos, images and PDFs: convert them, join them, split them. Turn a video into a GIF or an MP4, or take the sound out of it. Zip files are coming.'} onFiles={addFiles} heading={!tool} />
          <History recs={recent} onAgain={reconvert} onRemove={dropRecent} onClear={wipeRecent} note={again} />
          <section className="trio" aria-label="Why people use HereYouGo">
            <div className="card"><h2>Never uploaded</h2><p>Your files never leave your device. They aren&rsquo;t sent to us or anyone else.</p></div>
            <div className="card"><h2>No limits</h2><p>No account, no watermark, as many files as you like.</p></div>
            <div className="card"><h2>Straight answers</h2><p>If something can&rsquo;t be done in your browser, we tell you before you start.</p></div>
          </section>
          <ToolsList />
        </main>
      ) : showPdf ? (
        <Suspense fallback={<main className="bench"><p className="loading"><span className="spin" aria-hidden="true" /> Getting ready…</p></main>}><PdfBench sources={pdfSources} pool={pool.current} initial={tool?.action} skipped={items.filter((i) => i.meta && !pdfSources.includes(i as never)).length} onAdd={addFiles} onRemove={remove} onBack={pdfMode && !items.some((i) => i.meta?.kind.family === 'pdf') && tool?.engine !== 'pdf' ? () => setPdfMode(false) : undefined} /></Suspense>
      ) : showMedia ? (
        <Suspense fallback={<main className="bench"><p className="loading"><span className="spin" aria-hidden="true" /> Getting ready…</p></main>}><MediaBench sources={mediaSources} skipped={items.filter((i) => i.meta && i.meta.kind.family !== 'video' && i.meta.kind.family !== 'audio').length} initial={mediaStart} gifOk={!!caps?.videoDecode} onGif={() => { setMediaMode(null); setGifMode(true) }} onAdd={addFiles} onRemove={remove} onBack={mediaMode && !onlyMedia && tool?.engine !== 'media' ? () => setMediaMode(null) : undefined} /></Suspense>
      ) : showGif ? (
        <Suspense fallback={<main className="bench"><p className="loading"><span className="spin" aria-hidden="true" /> Getting ready…</p></main>}><GifBench sources={videoSources} skipped={items.filter((i) => i.meta && i.meta.kind.family !== 'video').length} onAdd={addFiles} onRemove={remove} onFormat={(target) => { setGifMode(false); setMediaMode({ target }) }} onBack={gifMode && !onlyMedia && tool?.engine !== 'video-gif' ? () => setGifMode(false) : undefined} /></Suspense>
      ) : (
        <main className="bench">
          <div className="bench-grid">
            <div className="stage-col">
              {sel && <Stage item={toStage(sel)} view={view} onView={setView} onEdit={(e) => setEdit(sel.id, e)}
                bar={{ items: stageItems, selected: sel.id, onSelect: (id) => { setSelected(id); setView('original') }, onRemove: remove, onAdd: addFiles, }} />}
              {hasJobs && (
                <DownloadBar
                  summary={working ? <span className="dl-wait"><span className="spin" aria-hidden="true" />Converting…</span>
                    : done.length > 1 ? <span className="dl-sum-t">{done.length} files · <SizeChange before={before} after={after} /></span>
                    : done[0]?.job?.out ? <SizeChange before={done[0].file.size} after={done[0].job.out.blob.size} /> : ''}
                  label={done.length > 1 ? `Download all ${done.length} (.zip)` : `Download ${done[0] ? TO_NAME[done[0].job!.to] : ''}`.trim()}
                  disabled={!!working || !done.length}
                  onClick={() => (done.length > 1 ? void downloadAll() : done[0]?.job?.out && download(done[0].job.out.blob, done[0].job.out.name))}
                  secondary={done.length > 1 && selOut && !working ? <button type="button" className="link solo" onClick={() => download(selOut.blob, selOut.name)}>Just {selOut.name}</button> : undefined}
                  note={privateCount > 0 ? <p className="trust-line"><span aria-hidden="true">✓</span> {hasGps ? 'Location' : 'Camera details'}{hasGps && hasCamera ? ' and camera details' : ''} {hasGps && !hasCamera && privateCount === 1 ? 'was' : 'were'} removed from the new {privateCount === 1 ? 'file' : 'files'}.</p> : undefined}
                />
              )}
            </div>

            <Panel>
              {groups.filter((g) => g.kind.family !== 'image').map((g) => (
                <Step key={g.id} title={groups.length > 1 ? g.label : 'Convert to'}>
                  <Choose group={g} showLabel={false} chosenLabel={chosen[g.id] ? TO_NAME[chosen[g.id] as OutputFormat] : undefined} onPick={(a) => pick(g, a)} onChange={() => change(g)} />
                </Step>
              ))}

              {imageChosen && (jobTargets.size > 0) && (
                <Step title="Adjust">
                  {warns.map((w) => <p key={w} className="warn-note">{w}</p>)}
                  <div className="adj">
                    {hasLossy ? (
                      <div className="fld"><span className="fld-row"><span>Quality <b className="tnum">{Math.round(opts.quality * 100)}%</b></span></span>
                        <Slider value={opts.quality} min={0.1} max={1} step={0.01} snap={0.02} marks={QUALITY_MARKS} label="Quality" valueText={`${Math.round(opts.quality * 100)} percent`} onChange={(v) => setOpt({ quality: v }, false)} onCommit={settle} />
                      </div>
                    ) : null}
                    {jobTargets.has('png') && <ColoursField value={opts.colors ?? 0} onChange={(v) => setOpt({ colors: v }, false)} onCommit={settle} />}
                    <SizeField rule={opts} dims={shownDims} many={items.length > 1} onChange={(r) => setOpt(r, false)} onCommit={settle} />
                    {jobTargets.has('jpeg') && anyAlpha && (
                      <label className="fld-line"><span>Fill see-through areas</span>
                        <span className="swatch"><span className="tnum">{opts.background.toUpperCase()}</span>
                          <input type="color" aria-label="Fill colour for see-through areas" value={opts.background} onChange={(e) => { optsRef.current = { ...optsRef.current, background: e.target.value }; setOpts((o) => ({ ...o, background: e.target.value })); live() }} onBlur={settle} />
                        </span>
                      </label>
                    )}
                  </div>
                </Step>
              )}

              {groups.filter((g) => g.kind.family === 'image' && chosen[g.id]).map((g) => (
                <Step key={g.id} title="Format"><FormatPicker group={g} value={chosen[g.id]} onPick={(to) => switchTo(g, to)} /></Step>
              ))}

              {items.some((i) => i.meta?.kind.family === 'image') && (
                <Step title="Or">
                  <button type="button" className="link solo" onClick={() => setPdfMode(true)}>Put these pictures in one PDF</button>
                </Step>
              )}

            </Panel>
          </div>
        </main>
      )}

      {dragging > 0 && <DragOverlay count={dragging} />}
    </div>
  )
}

function ToolsList() {
  return (
    <section className="tools" aria-label="Everything we can do">
      <h2>Or pick a tool</h2>
      {(Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map((g) => {
        const list = TOOLS.filter((t) => t.group === g)
        return (
          <div key={g} id={g} className="tools-grp">
            <h3>{GROUPS[g]}</h3>
            <ul>{list.map((t) => <li key={t.slug}>{t.status === 'live' ? <a href={`/${t.slug}/`}>{t.h1}</a> : <span className="soon">{t.h1} <i>soon</i></span>}</li>)}</ul>
          </div>
        )
      })}
    </section>
  )
}
