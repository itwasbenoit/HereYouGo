import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { canShareFiles, download, saveMany } from '../lib/files.ts'
import { clearHistory, listHistory, makeThumb, putHistory, removeHistory, type HistoryRecord } from '../lib/history.ts'
import { loadPrefs, savePrefs } from '../lib/prefs.ts'
import { formatName } from '../lib/kinds.ts'
import { readMeta, type FileMeta } from '../lib/metadata.ts'
import { groupId, planGroups, recommendFor, warningsFor, type Capabilities, type Combine, type Group } from '../lib/planner.ts'
import { toolBlurb, toolName, type ToolDef } from '../tools/registry.ts'
import type { ConvertOptions } from '../tools/image-convert/convert.ts'
import { DEFAULT_TRACE } from '../tools/image-svg/settings.ts'
import { DEFAULT_OPTIMIZE, optimizeSvg } from '../tools/image-svg/optimize.ts'
import { TraceFields, TraceStyle } from './TraceFields.tsx'
import { OptimizeFields } from './OptimizeFields.tsx'
import { acceptAttr, outputName, type OutputFormat } from '../tools/image-convert/formats.ts'
import { ConvertPool } from '../tools/image-convert/runner.ts'
import { probeCaps } from './caps.ts'
import { DownloadBar, dl } from './DownloadBar.tsx'
import { Panel, Step } from './Panel.tsx'
import { GroupFormat } from './GroupFormat.tsx'
import { FormatPicker, type Pick } from './FormatPicker.tsx'
import { Stage, type StageItem } from './Stage.tsx'
import { makePreview, type Preview } from './preview.ts'
import { DragOverlay, DropArea } from './DropArea.tsx'
import { useWindowDrop } from './useWindowDrop.ts'
import { Header } from './Header.tsx'
import { ToolsList } from './ToolsList.tsx'
import { HomeHero, HowItWorks } from './Home.tsx'
import { CombinePanel } from './combine/CombinePanel.tsx'
import { useCombine } from './combine/useCombine.ts'
import { moved } from './reorder.ts'
import { Stat, Stats } from '../ui/Stage.tsx'
import { formatBytes } from '../lib/files.ts'
import { handleFor } from './handles.ts'
import { History } from './History.tsx'
import { AiPipeline, aiSupported } from '../tools/ai/pipeline.ts'
import { AI_OFF, aiActive, aiKey, aiName, type AiJob, type AiSettings, type Background } from '../tools/ai/settings.ts'
import { bestScale } from '../tools/ai/upscale.ts'
import type { Made } from '../tools/ai/pipeline.ts'
import { enlargeFactor, isResized } from '../tools/image-convert/size.ts'
import { editedSize, isEdited, type Edit } from '../tools/image-convert/edit.ts'
import { AiStep } from './AiStep.tsx'
import { Sort, sortChoices, type Focus } from './Sort.tsx'
import { ColoursField, FillField, QUALITY_MARKS, Row, SizeField } from './Fields.tsx'
import { Segmented, SizeChange, Slider } from '../ui/index.ts'
import { t } from '../i18n/index.ts'

const GifBench = lazy(() => import('./GifBench.tsx').then((m) => ({ default: m.GifBench })))
const MediaBench = lazy(() => import('./MediaBench.tsx').then((m) => ({ default: m.MediaBench })))
const PdfBench = lazy(() => import('./PdfBench.tsx').then((m) => ({ default: m.PdfBench })))
const ArchiveBench = lazy(() => import('./ArchiveBench.tsx').then((m) => ({ default: m.ArchiveBench })))
const TextBench = lazy(() => import('./TextBench.tsx').then((m) => ({ default: m.TextBench })))
const ZipBench = lazy(() => import('./ZipBench.tsx').then((m) => ({ default: m.ZipBench })))
const PdfPreview = lazy(() => import('./combine/PdfPreview.tsx'))

const waiting = <main className="bench"><p className="loading"><span className="spin" aria-hidden="true" /> {t('Getting ready…')}</p></main>

type Choice = OutputFormat | 'auto'
interface Out { blob: Blob; url: string; name: string; w: number; h: number; decoder: 'native' | 'wasm'; same?: boolean }
interface Job { to: OutputFormat; status: 'working' | 'done' | 'error'; out?: Out; error?: string }
interface Item { id: string; file: File; /** an SVG as it came: `file` is its picture (PNG), this is the artwork itself */ orig?: File; /** turn and crop, set on the crop screen */ edit?: Edit; meta?: FileMeta; job?: Job; /** undefined = not tried yet, null = nothing to show */ preview?: Preview | null; /** a choice to apply as soon as the file is understood ('Convert again') */ want?: Choice; histId?: string; /** the picture after the smart edits, and what could not be done exactly */ src?: { key: string; file: File; factor: 1 | 2 | 4; note?: string }; /** what is going on right now, in plain words */ busy?: string }

let seq = 0
/** On a phone the finished picture is the first thing to see: crop handles over it would just get in the way of scrolling. */
const firstView = (): 'new' | 'original' => (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'new' : 'original')
/** Width and height the way the picture looks on screen. The preview is always turned the right way up, the file's own numbers may not be. */
const orientedDims = (it: Item): [number, number] | undefined => it.preview ? [it.preview.width, it.preview.height] : it.meta?.width && it.meta.height ? [it.meta.width, it.meta.height] : undefined
const TO_NAME: Record<OutputFormat, string> = { jpeg: 'JPG', png: 'PNG', webp: 'WebP', svg: 'SVG' }

export function Hub({ tool }: { tool?: ToolDef }) {
  const pool = useRef<ConvertPool>(null as unknown as ConvertPool)
  pool.current ??= new ConvertPool()
  const [caps, setCaps] = useState<Capabilities | null>(null)
  const [all, setItems] = useState<Item[]>([])
  /** one drop can hold different kinds of files: this is the kind being worked on ('What first?') */
  const [focus, setFocus] = useState<Focus | null>(null)
  const fam = (i: Item) => i.meta?.kind.family
  const inFocus = (i: Item, f: Focus) => !i.meta || (f === 'photos' ? fam(i) === 'image' : f === 'pdf' ? fam(i) === 'pdf' : f === 'join' ? fam(i) === 'image' || fam(i) === 'pdf' : f === 'media' ? fam(i) === 'video' || fam(i) === 'audio' : f === 'text' ? fam(i) === 'text' : fam(i) === 'archive')
  const activeFocus = focus && all.some((i) => i.meta && inFocus(i, focus)) ? focus : null
  const items = useMemo(() => (activeFocus ? all.filter((i) => inFocus(i, activeFocus)) : all), [all, activeFocus]) // eslint-disable-line react-hooks/exhaustive-deps
  const [chosen, setChosen] = useState<Record<string, Choice>>({})
  const [prefs] = useState(loadPrefs)
  const [opts, setOpts] = useState<Omit<ConvertOptions, 'to'>>(() => { const p = loadPrefs(); return { quality: p.quality, background: p.background, maxEdge: p.maxEdge, colors: 0, scale: tool?.ai?.scale, keepMeta: p.keepMeta, trace: DEFAULT_TRACE } })
  // Smart edits (remove or blur the background, make bigger) run first; everything else works on their result.
  const ai = useRef<AiPipeline>(null as unknown as AiPipeline)
  ai.current ??= new AiPipeline()
  const [smart, setSmart] = useState<AiSettings>(() => ({ ...AI_OFF, background: tool?.ai?.background ?? AI_OFF.background }))
  const aiBusy = useRef(new Map<string, Promise<Made>>())
  const aiKeyNow = useRef('')
  const smartRef = useRef(smart); smartRef.current = smart
  const selIdRef = useRef<string | undefined>(undefined)
  useEffect(() => { const a = ai.current; return () => a.dispose() }, [])
  const [recent, setRecent] = useState<HistoryRecord[]>([])
  const [again, setAgain] = useState<string | undefined>()
  const againInput = useRef<HTMLInputElement>(null)
  const wantRef = useRef<Choice | undefined>(undefined)
  const [selected, setSelected] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  /** all the pictures in ONE file (a PDF or a GIF) instead of one file each */
  const [combineKind, setCombineKind] = useState<Combine | null>(tool?.combine ?? null)
  /** the person picked 'video to GIF' */
  const [gifMode, setGifMode] = useState(false)
  /** the person picked a video or sound action: what it starts with */
  const [mediaMode, setMediaMode] = useState<ToolDef['media'] | null>(null)
  const optsRef = useRef(opts); optsRef.current = opts
  const itemsRef = useRef<Item[]>([]); itemsRef.current = all
  const chosenRef = useRef<Record<string, Choice>>({}); chosenRef.current = chosen
  const liveTimer = useRef<number | undefined>(undefined)
  /** the next conversion of the open picture came from the panel: show its Result */
  const toResult = useRef(false)
  const previewing = useRef(false)
  const [view, setView] = useState<'new' | 'original'>(firstView)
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
    setFocus(null)
    setItems((xs) => [...xs, ...fresh])
    setStatus(t('{n, plural, one {# file} other {# files}} added', { n: files.length }))
    for (const f of fresh) void readMeta(f.file).then((meta) => setItems((xs) => xs.map((x) => (x.id === f.id ? { ...x, meta, file: meta.raster ?? x.file, orig: meta.raster ? x.file : undefined } : x))))
    return fresh.map((f) => f.id)
  }, [])

  /** Files taken out of an archive carry on in the app: the archive steps aside and they open in the right workbench. */
  const [backTo, setBackTo] = useState<{ archive: Item; ids: string[] } | null>(null)
  const carryOn = useCallback((archiveId: string, files: File[]) => {
    const archive = itemsRef.current.find((x) => x.id === archiveId)
    setItems((xs) => xs.filter((x) => x.id !== archiveId))
    const ids = addFiles(files) ?? []
    if (archive) setBackTo({ archive, ids })
  }, [addFiles])
  /** Back to the archive: the files taken out go away, the archive opens again. */
  const backToArchive = () => {
    if (!backTo) return
    const { archive, ids } = backTo
    for (const id of ids) { const g = itemsRef.current.find((x) => x.id === id); if (g?.job?.out) { URL.revokeObjectURL(g.job.out.url); urls.current.delete(g.job.out.url) } runs.current.set(id, (runs.current.get(id) ?? 0) + 1) }
    setItems((xs) => [...xs.filter((x) => !ids.includes(x.id)), { id: archive.id, file: archive.file, meta: archive.meta }])
    setChosen({}); setSelected(null); setCombineKind(tool?.combine ?? null); setGifMode(false); setMediaMode(null); setView(firstView()); setBackTo(null)
  }

  const dragging = useWindowDrop(addFiles)

  // PDFs (alone or joined with pictures) get their own workbench. Pictures going into one PDF stay on this one.
  // Markdown and text files open into the text-to-PDF workbench.
  const textSources = items.filter((i): i is Item & { meta: FileMeta } => i.meta?.kind.family === 'text')
  const showText = tool?.archive !== 'create' && textSources.length > 0 && (tool?.engine === 'text' || textSources.length === items.length)
  const showPdf = !showText && tool?.archive !== 'create' && (tool?.engine === 'pdf' || items.some((i) => i.meta?.kind.family === 'pdf'))
  const pdfSources = items.filter((i): i is Item & { meta: FileMeta } => !!i.meta && (i.meta.kind.family === 'pdf' || i.meta.kind.family === 'image'))

  // Videos and sound open straight into their workbench, like photos and PDFs: preview, edit, then the format at the end.
  // A GIF or media tool page, or a pick from the choices (a mixed drop), opens its workbench too.
  const videoSources = items.filter((i): i is Item & { meta: FileMeta } => i.meta?.kind.family === 'video')
  const mediaSources = items.filter((i): i is Item & { meta: FileMeta } => i.meta?.kind.family === 'video' || i.meta?.kind.family === 'audio')
  const onlyMedia = items.length > 0 && items.every((i) => i.meta?.kind.family === 'video' || i.meta?.kind.family === 'audio')
  const showGif = !showPdf && videoSources.length > 0 && !!caps?.videoDecode && !mediaMode && (gifMode || tool?.engine === 'video-gif')
  const showMedia = !showPdf && !showGif && mediaSources.length > 0 && (!!mediaMode || tool?.engine === 'media' || onlyMedia)
  const mediaStart = mediaMode ?? tool?.media

  // Archives open straight into their own workbench; the "Create a ZIP" tool takes any file.
  const archiveSources = items.filter((i): i is Item & { meta: FileMeta } => i.meta?.kind.family === 'archive')
  const showZip = tool?.archive === 'create' && items.length > 0
  const showArchive = !showZip && !showPdf && archiveSources.length > 0 && (tool?.engine === 'archive' || archiveSources.length === items.length)

  // ---- planning -----------------------------------------------------------------------------------------------------
  const groups = useMemo<Group[]>(() => (caps ? planGroups(items.filter((i) => i.meta).map((i) => ({ id: i.id, meta: i.meta! })), caps) : []), [items, caps])

  // ---- many pictures into one file ----------------------------------------------------------------------------------
  const imageItems = items.filter((i) => i.meta?.kind.family === 'image')
  const combineReady = !!combineKind && groups.find((g) => g.kind.family === 'image')?.actions.some((a) => a.combine === combineKind && a.status === 'ready')
  const activeCombine: Combine | null = combineReady ? combineKind : null
  const combine = useCombine({ kind: activeCombine, items: imageItems.map((i) => ({ id: i.id, file: i.file, alpha: !!i.meta?.alpha, edit: i.edit })), pool: pool.current })
  const reorder = (from: number, to: number) => setItems((xs) => { const imgs = xs.filter((x) => x.meta?.kind.family === 'image'); const ids = moved(imgs.map((x) => x.id), from, to); return [...ids.map((id) => imgs.find((x) => x.id === id)!), ...xs.filter((x) => !imgs.includes(x))] })
  // A finished GIF is what you want to look at.
  useEffect(() => { if (activeCombine === 'gif' && combine.out?.key) setView('new') }, [activeCombine, combine.out?.key])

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
      setAgain(t("We couldn't open {name} from where it was. Choose it again to convert it the same way.", { name: r.name }))
      return
    }
    setAgain(t('Choose {name} again to convert it the same way.', { name: r.name }))
    againInput.current?.click()
  }

  // ---- running ------------------------------------------------------------------------------------------------------
  const run = useCallback((id: string, file: File, meta: FileMeta, choice: Choice) => {
    // A change made in the panel (format, size, quality, smart edits) shows its Result when it is ready. Crop edits stay where they are.
    const focusResult = toResult.current && selIdRef.current === id
    if (focusResult) toResult.current = false
    const edit = itemsRef.current.find((x) => x.id === id)?.edit
    // Smart edits: the background choice, and how much bigger the Size slider asks for (past "Original" is AI).
    const it0 = itemsRef.current.find((x) => x.id === id)
    const d0 = it0 && orientedDims(it0), sized = d0 && editedSize(d0[0], d0[1], edit)
    const job: AiJob = { ...smartRef.current, factor: sized && choice !== 'svg' ? enlargeFactor(sized[0], sized[1], optsRef.current) : 1 }
    const smartOn = aiActive(job)
    let to: OutputFormat = choice === 'auto' ? recommendFor(meta, capsRef.current ?? { webpEncode: true, videoDecode: false }) : choice
    if (choice === 'auto' && job.background === 'remove' && to === 'jpeg') to = 'png' // a removed background is see-through
    const token = (runs.current.get(id) ?? 0) + 1
    runs.current.set(id, token)
    const swap = (j: Job) => setItems((xs) => xs.map((x) => { if (x.id !== id) return x; if (x.job?.out && j.out?.url !== x.job.out.url) { URL.revokeObjectURL(x.job.out.url); urls.current.delete(x.job.out.url) } return { ...x, job: j, busy: undefined } }))
    // An SVG going to SVG is made smaller as the artwork it is, not traced from its picture. Lossless, so turning, cropping and sizing do not apply.
    const artwork = choice === 'svg' && meta.kind.format === 'svg' ? it0?.orig : undefined
    if (artwork) {
      setItems((xs) => xs.map((x) => (x.id === id ? { ...x, job: { to: 'svg', status: 'working', out: x.job?.out }, busy: undefined } : x)))
      void artwork.text().then((t) => optimizeSvg(t, optsRef.current.optimize ?? DEFAULT_OPTIMIZE)).then((r) => {
        if (runs.current.get(id) !== token) return
        const blob = new Blob([r.svg], { type: 'image/svg+xml' }), url = URL.createObjectURL(blob); urls.current.add(url)
        const out: Out = { blob, url, name: outputName(artwork.name, 'svg'), w: meta.width ?? 0, h: meta.height ?? 0, decoder: 'native', same: r.after >= r.before }
        swap({ to: 'svg', status: 'done', out })
        void record(id, artwork, meta, 'svg', out)
      }, (e: Error) => { if (runs.current.get(id) === token) setItems((xs) => xs.map((x) => (x.id === id ? { ...x, job: { to: 'svg', status: 'error', error: t('This SVG could not be optimized ({reason})', { reason: e.message }) }, busy: undefined } : x))) })
      return
    }
    // Same format in and out ("Smaller JPG", "Smaller PNG"): the file is squeezed again. A PNG is squeezed by using fewer colours.
    const sameFormat = !smartOn && meta.kind.family === 'image' && meta.kind.format === to
    const colors = to === 'png' ? (sameFormat ? optsRef.current.colors || 256 : optsRef.current.colors) : 0
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, job: { to, status: 'working', out: x.job?.out }, busy: undefined } : x)))
    const say = (busy: string) => setItems((xs) => xs.map((x) => (x.id === id && x.job?.status === 'working' ? { ...x, busy } : x)))
    // The picture the rest works on: the original, or what the smart edits made of it (made once per choice, then kept).
    const source = async (): Promise<{ file: File; factor: number }> => {
      if (!smartOn) return { file, factor: 1 }
      const key = aiKey(job)
      const have = itemsRef.current.find((x) => x.id === id)?.src
      if (have?.key === key) return { file: have.file, factor: have.factor }
      if (aiKeyNow.current !== key) { ai.current.abort(); aiBusy.current.clear(); aiKeyNow.current = key } // the choice moved on: drop the old work
      let p = aiBusy.current.get(id)
      if (!p) {
        say(t('Getting ready…'))
        const mine = ai.current.make(file, meta.kind.format === 'heic', job, pool.current, say)
        p = mine
        aiBusy.current.set(id, mine)
        mine.then((m) => { setItems((xs) => xs.map((x) => (x.id === id ? { ...x, src: { key, file: m.file, factor: m.factor, note: m.note } } : x))) }, () => {})
          .finally(() => { if (aiBusy.current.get(id) === mine) aiBusy.current.delete(id) })
      }
      const m = await p
      return { file: m.file, factor: m.factor }
    }
    source().then(({ file: src, factor }) => {
      if (runs.current.get(id) !== token) throw Object.assign(new Error('Stopped.'), { code: 'cancelled' })
      // the picture is already `factor` times bigger: the size asked for is that much less of it
      const scale = factor > 1 ? Math.min(1, (optsRef.current.scale ?? 1) / factor) : optsRef.current.scale
      return pool.current.run(src, { ...optsRef.current, scale, colors, to, rotate: edit?.rotate, crop: edit?.crop })
    }).then(
      (r) => {
        if (runs.current.get(id) !== token) return
        // Squeezing a file that was already small can make it bigger. Then the original is the better answer.
        if (sameFormat && !isResized(optsRef.current) && !isEdited(edit) && r.blob.size >= file.size) {
          const orig = URL.createObjectURL(file); urls.current.add(orig)
          swap({ to, status: 'done', out: { blob: file, url: orig, name: file.name, w: r.width, h: r.height, decoder: r.decoder, same: true } })
          return
        }
        const url = URL.createObjectURL(r.blob); urls.current.add(url)
        const out: Out = { blob: r.blob, url, name: outputName(smartOn ? `${aiName(file.name, job)}.png` : file.name, to), w: r.width, h: r.height, decoder: r.decoder }
        swap({ to, status: 'done', out })
        if ((smartOn || focusResult) && selIdRef.current === id) setView('new') // what you just changed is what you came to see
        void record(id, file, meta, to, out)
      },
      (e: Error & { code?: string }) => { if (runs.current.get(id) === token && e.code !== 'cancelled') setItems((xs) => xs.map((x) => (x.id === id ? { ...x, job: { to, status: 'error', error: e.message }, busy: undefined } : x))) },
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
  selIdRef.current = selId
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
    if (activeCombine) return
    for (const it of items) {
      if (!it.meta || it.job) continue
      const to = chosen[groupId(it.meta.kind)]
      if (to) run(it.id, it.file, it.meta, to)
    }
  }, [items, chosen, run, activeCombine])

  // Images get a smart default the moment they are understood, so there is something to look at and adjust straight away.
  useEffect(() => {
    if (showPdf) return
    const next: Record<string, Choice> = {}
    for (const g of groups) {
      if (g.kind.family !== 'image' || g.id in chosen) continue
      const a = g.actions.find((x) => x.recommended && x.to) ?? g.actions.find((x) => x.status === 'ready' && x.to)
      if (a?.to) next[g.id] = smartRef.current.background === 'remove' && a.to === 'jpeg' ? 'png' : a.to
    }
    if (Object.keys(next).length) setChosen((c) => ({ ...next, ...c }))
  }, [groups, chosen, showPdf])

  /** Switching format re-runs every file of that kind with the new target. */
  const switchTo = (g: Group, to: Choice) => {
    toResult.current = true
    setChosen((c) => ({ ...c, [g.id]: to }))
    for (const i of items) if (i.meta && groupId(i.meta.kind) === g.id && i.job) run(i.id, i.file, i.meta, to)
    toResult.current = false
  }
  /** From the Format row: a format (one file each) or PDF/GIF (all in one). Going into PDF/GIF drops the single-file results; coming back remakes them. */
  const pickFormat = (g: Group, p: Pick) => {
    if ('combine' in p) {
      if (activeCombine === p.combine) return
      for (const id of g.fileIds) runs.current.set(id, (runs.current.get(id) ?? 0) + 1)
      setItems((xs) => xs.map((x) => { if (!g.fileIds.includes(x.id)) return x; if (x.job?.out) { URL.revokeObjectURL(x.job.out.url); urls.current.delete(x.job.out.url) } return { ...x, job: undefined } }))
      setCombineKind(p.combine); setView(firstView())
    } else { setCombineKind(null); switchTo(g, p.to) }
  }
  // Dragging the slider only marks the settings as changed. We convert once it has been still for a moment, or the moment
  // the person lets go. Converting at every pixel of the drag would burn battery for pictures nobody looks at.
  const dirty = useRef(false)
  const rerunAll = (override: Record<string, Choice> = {}) => {
    window.clearTimeout(liveTimer.current); dirty.current = false
    if (activeCombine) return
    toResult.current = true
    // the picture on screen first, then the rest
    ;[...items].sort((x, y) => +(y.id === selId) - +(x.id === selId)).forEach((i) => { const c = i.meta && (override[groupId(i.meta.kind)] ?? chosen[groupId(i.meta.kind)]); if (i.job && i.meta && c) run(i.id, i.file, i.meta, c) })
    toResult.current = false
  }
  const setOpt = (patch: Partial<Omit<ConvertOptions, 'to'>>, now: boolean) => { optsRef.current = { ...optsRef.current, ...patch }; setOpts((o) => ({ ...o, ...patch })); if (now) rerunAll(); else live() }
  const rerunRef = useRef(rerunAll); rerunRef.current = () => rerunAll()
  const live = () => { dirty.current = true; window.clearTimeout(liveTimer.current); liveTimer.current = window.setTimeout(() => rerunRef.current(), 450) }
  /** On release: convert now, but only if something actually changed since the last conversion. */
  const settle = () => { if (dirty.current) rerunAll() }
  /** A smart edit was switched. What was running stops; the pictures are made again with the new choice. */
  const setSmartEdit = (background: Background) => {
    const next = { ...smartRef.current, background }
    smartRef.current = next; setSmart(next)
    ai.current.abort(); aiBusy.current.clear(); aiKeyNow.current = ''
    // a removed background is see-through, and a JPG cannot be
    const toPng: Record<string, Choice> = {}
    if (next.background === 'remove') for (const g of groups) if (g.kind.family === 'image' && chosen[g.id] === 'jpeg') toPng[g.id] = 'png'
    if (Object.keys(toPng).length) setChosen((c) => ({ ...c, ...toPng }))
    rerunAll(toPng)
  }
  const clearAll = () => {
    ai.current.abort(); aiBusy.current.clear(); aiKeyNow.current = ''
    urls.current.forEach((u) => URL.revokeObjectURL(u)); urls.current.clear(); runs.current.clear()
    setItems([]); setFocus(null); setBackTo(null); setChosen({}); setSelected(null); setCombineKind(tool?.combine ?? null); setGifMode(false); setMediaMode(null); setStatus(t('Cleared'))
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
  const hasGps = items.some((i) => i.meta?.gps)
  /** some picture carries its date, camera or location: then keeping or leaving them out is a choice */
  const hasDetails = items.some((i) => i.meta?.gps || i.meta?.make || i.meta?.model || i.meta?.taken)
  const before = done.reduce((n, i) => n + (i.orig ?? i.file).size, 0)
  const after = done.reduce((n, i) => n + (i.job?.out?.blob.size ?? 0), 0)
  const downloadAll = () => saveMany(done.map((i) => ({ name: i.job!.out!.name, blob: i.job!.out!.blob })), 'hereyougo-files.zip')

  const toStage = (it: Item): StageItem => ({
    id: it.id, name: it.file.name, size: it.file.size, meta: it.meta, preview: it.preview,
    edit: it.edit, dims: orientedDims(it),
    out: it.job?.out && { url: it.job.out.url, name: it.job.out.name, w: it.job.out.w, h: it.job.out.h, size: it.job.out.blob.size, same: it.job.out.same },
    status: it.job?.status === 'done' ? 'done' : it.job?.status === 'working' ? 'working' : it.job?.status === 'error' ? 'error' : 'idle',
    to: it.job ? TO_NAME[it.job.to] : undefined,
    busy: it.busy, transparent: smart.background === 'remove' && it.job?.to !== 'jpeg',
  })
  const stageItems = items.map(toStage)
  const warns = sel?.meta && sel.job ? warningsFor(sel.meta, sel.job.to) : []
  const empty = all.length === 0
  // Different kinds of files in one drop (and no tool page that already says what to do): ask what first, never leave files out.
  const kinds = {
    photos: all.filter((i) => fam(i) === 'image').map((i) => i.meta!.kind.format.toUpperCase()),
    pdfs: all.filter((i) => fam(i) === 'pdf').map(() => 'PDF'),
    media: { video: all.filter((i) => fam(i) === 'video').length, audio: all.filter((i) => fam(i) === 'audio').length, names: all.filter((i) => fam(i) === 'video' || fam(i) === 'audio').map((i) => i.meta!.kind.format.toUpperCase()) },
    archives: all.filter((i) => fam(i) === 'archive').map((i) => i.meta!.kind.format.toUpperCase()),
    texts: all.filter((i) => fam(i) === 'text').map((i) => formatName(i.meta!.kind.format)),
  }
  const kindCount = +!!kinds.photos.length + +!!kinds.pdfs.length + +!!(kinds.media.video + kinds.media.audio) + +!!kinds.archives.length + +!!kinds.texts.length
  const waitingForKinds = !tool && !activeFocus && all.length > 1 && all.some((i) => !i.meta)
  const sorting = !tool && !activeFocus && all.length > 1 && !all.some((i) => !i.meta) && kindCount > 1
  const title = tool && empty ? (tool.engine === 'video-gif' ? t('Drop your video here') : tool.engine === 'media' || tool.engine === 'archive' || tool.engine === 'text' ? t('Drop your {noun} here', { noun: t(tool.noun ?? 'video') }) : tool.engine === 'pdf' && !tool.from ? t('Drop your PDF here') : t('Drop your {format} files here', { format: tool.from?.length === 1 ? formatName(tool.from[0]) : t('image') })) : t('Drop anything.')
  const fullDims = sel && orientedDims(sel)
  // Past "Original" the Size slider makes the picture bigger with AI, as far as this picture can go in a browser.
  const maxBig = aiSupported() && fullDims ? bestScale(fullDims[0], fullDims[1]) || 1 : 1
  const shownDims = fullDims && editedSize(fullDims[0], fullDims[1], sel?.edit)
  const selOut = sel?.job?.status === 'done' ? sel.job.out : undefined
  const sourceBytes = imageItems.reduce((n, i) => n + i.file.size, 0)
  const cOut = combine.out, cWorking = combine.status === 'working'
  const orderEntries = imageItems.map((i) => { const d = orientedDims(i); return { id: i.id, name: i.file.name, thumb: i.preview?.url, dims: d && editedSize(d[0], d[1], i.edit) } })
  const combinedStage = activeCombine ? {
    name: cOut?.name ?? (activeCombine === 'pdf' ? t('Your PDF') : t('Your GIF')),
    node: !cOut ? null : activeCombine === 'pdf'
      ? <Suspense fallback={<p className="loading"><span className="spin" aria-hidden="true" /> {t('Opening your PDF…')}</p>}><PdfPreview blob={cOut.blob} /></Suspense>
      : cOut.url ? <div className="canvas gif-result"><img src={cOut.url} alt={t('Your GIF')} /></div> : null,
    stats: cOut ? <Stats id={cOut.key}>
      {activeCombine === 'pdf' ? <Stat label={t('Pages')}><b>{cOut.count}</b><small>{t('{n, plural, one {page} other {pages}}', { n: cOut.count })}</small></Stat> : <Stat label={t('Dimensions')}><b>{cOut.width} × {cOut.height}</b><small>{t('{n, plural, one {# frame} other {# frames}}', { n: cOut.count })}</small></Stat>}
      <Stat label={t('File size')}><SizeChange before={sourceBytes} after={cOut.blob.size} /></Stat></Stats> : undefined,
  } : undefined
  const gifStale = activeCombine === 'gif' && (!cOut || !combine.fresh)
  const combinedBar = {
    summary: cWorking ? <span className="dl-wait"><span className="spin" aria-hidden="true" />{activeCombine === 'gif' ? t('Making your GIF… {pct}%', { pct: Math.round(combine.progress * 100) }) : t('Making your PDF…')}</span>
      : cOut && !gifStale ? <SizeChange before={sourceBytes} after={cOut.blob.size} /> : <SizeChange before={sourceBytes} />,
    label: gifStale ? t('Make GIF') : activeCombine === 'gif' ? dl('Download GIF') : dl('Download PDF'),
    disabled: gifStale ? cWorking : !cOut || cWorking,
    onClick: () => (gifStale ? void combine.make() : cOut && download(cOut.blob, cOut.name)),
    secondary: cWorking && activeCombine === 'gif' ? <button type="button" className="link solo" onClick={combine.cancel}>{t('Cancel')}</button> : undefined,
    note: combine.error ? <p className="warn-note" role="alert">{combine.error}</p>
      : activeCombine === 'gif' && cOut && !gifStale && cOut.blob.size > 15 * 1024 * 1024 ? <p className="warn-note">{t('This GIF is large ({size}). Many sites and chat apps refuse files over 10 to 15 MB. Try fewer colours or a smaller width.', { size: formatBytes(cOut.blob.size) })}</p> : undefined,
  }
  /** SVGs being made smaller as they are: nothing to resize */
  const svgOnly = jobTargets.size === 1 && jobTargets.has('svg') && items.length > 0 && items.every((i) => i.orig)
  const hasLossy = jobTargets.has('jpeg') || jobTargets.has('webp')
  // See-through areas (a removed background, a PNG with holes) need a colour when the picture is saved as a JPG.
  const fillField = jobTargets.has('jpeg') && (anyAlpha || smart.background === 'remove') ? (
    <FillField label={t('Fill see-through areas')} value={opts.background} onChange={(v) => { optsRef.current = { ...optsRef.current, background: v }; setOpts((o) => ({ ...o, background: v })); live() }} onCommit={settle} />
  ) : null
  const imageChosen = !!activeCombine || groups.some((g) => g.kind.family === 'image' && chosen[g.id])

  // The phone's Back button (Android, or the iOS swipe) steps back to the drop screen instead of leaving the page with the work.
  const back = useRef({ clear: clearAll, unsort: () => {}, focused: false }); back.current = { clear: clearAll, unsort: () => setFocus(null), focused: !!activeFocus && !tool }
  const pushed = useRef(false)
  useEffect(() => {
    if (!empty && !pushed.current) { history.pushState({ hyg: 1 }, ''); pushed.current = true }
    else if (empty && pushed.current) { pushed.current = false; if (history.state?.hyg) history.back() }
  }, [empty])
  useEffect(() => {
    const on = () => {
      if (!pushed.current) return
      if (back.current.focused) { history.pushState({ hyg: 1 }, ''); back.current.unsort(); return }
      pushed.current = false; back.current.clear()
    }
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [])

  return (
    <div className={`wrap${empty && !tool ? ' home' : ''}`}>
      {empty && !tool ? <div className="field"><Header home /><HomeHero onFiles={addFiles} /></div> : <Header />}

      <p className="sr-only" aria-live="polite">{status}</p>
      <input ref={againInput} className="sr-only" tabIndex={-1} type="file" accept={acceptAttr()} onChange={(e) => { addFiles([...(e.target.files ?? [])], wantRef.current); e.target.value = '' }} aria-hidden="true" />
      {!empty && <h1 className="sr-only">{tool ? toolName(tool) : t('Your files')}</h1>}

      {activeFocus && !tool && !empty && !backTo && (
        <nav className="crumb" aria-label={t('Breadcrumb')}><button type="button" className="link solo" onClick={() => setFocus(null)}>{t('← All {n} files', { n: all.length })}</button></nav>
      )}

      {backTo && !empty && items.some((i) => backTo.ids.includes(i.id)) && (
        <nav className="crumb" aria-label={t('Breadcrumb')}><button type="button" className="link solo" onClick={backToArchive}>{t('← Back to {name}', { name: backTo.archive.file.name })}</button></nav>
      )}
      {empty ? (
        <main className="empty">
          {tool && <div className="hero"><h1>{toolName(tool)}</h1><p>{toolBlurb(tool)}</p></div>}
          {tool && <DropArea big title={title} sub={t('Your files never leave your device. Nothing is uploaded.')} onFiles={addFiles} />}
          <History recs={recent} onAgain={reconvert} onRemove={dropRecent} onClear={wipeRecent} note={again} />
          {!tool && <HowItWorks />}
          <ToolsList />
        </main>
      ) : waitingForKinds ? waiting : sorting ? (
        <Sort choices={sortChoices(kinds)} onPick={setFocus} onClear={clearAll} />
      ) : showText ? (
        <Suspense fallback={waiting}><TextBench sources={textSources} initial={tool?.text} skipped={items.length - textSources.length} onAdd={addFiles} onRemove={remove} /></Suspense>
      ) : showPdf ? (
        <Suspense fallback={waiting}><PdfBench sources={pdfSources} pool={pool.current} initial={tool?.action} skipped={items.filter((i) => i.meta && !pdfSources.includes(i as never)).length} onAdd={addFiles} onRemove={remove} /></Suspense>
      ) : showZip ? (
        <Suspense fallback={waiting}><ZipBench sources={items} onAdd={addFiles} onRemove={remove} /></Suspense>
      ) : showArchive ? (
        <Suspense fallback={waiting}><ArchiveBench sources={archiveSources} skipped={items.length - archiveSources.length} initial={tool?.archive === 'zip' ? 'zip' : 'file'} onAdd={addFiles} onRemove={remove} onContinue={carryOn} /></Suspense>
      ) : showMedia ? (
        <Suspense fallback={waiting}><MediaBench sources={mediaSources} skipped={items.filter((i) => i.meta && i.meta.kind.family !== 'video' && i.meta.kind.family !== 'audio').length} initial={mediaStart} gifOk={!!caps?.videoDecode} onGif={() => { setMediaMode(null); setGifMode(true) }} onAdd={addFiles} onRemove={remove} onBack={mediaMode && !onlyMedia && tool?.engine !== 'media' ? () => setMediaMode(null) : undefined} /></Suspense>
      ) : showGif ? (
        <Suspense fallback={waiting}><GifBench sources={videoSources} skipped={items.filter((i) => i.meta && i.meta.kind.family !== 'video').length} onAdd={addFiles} onRemove={remove} onFormat={(target) => { setGifMode(false); setMediaMode({ target }) }} onBack={gifMode && !onlyMedia && tool?.engine !== 'video-gif' ? () => setGifMode(false) : undefined} /></Suspense>
      ) : (
        <main className="bench">
          <div className="bench-grid">
            <div className="stage-col">
              {sel && <Stage item={toStage(sel)} view={view} onView={setView} onEdit={(e) => setEdit(sel.id, e)} combined={combinedStage}
                bar={{ items: stageItems, selected: sel.id, onSelect: (id) => { setSelected(id); setView(firstView()) }, onRemove: remove, onAdd: addFiles, }} />}
              {activeCombine && <DownloadBar {...combinedBar} />}
              {!activeCombine && hasJobs && (
                <DownloadBar
                  summary={working ? <span className="dl-wait"><span className="spin" aria-hidden="true" />{sel?.busy ?? t('Converting…')}</span>
                    : done.length > 1 ? <span className="dl-sum-t">{t('{n} files', { n: done.length })} · <SizeChange before={before} after={after} /></span>
                    : done[0]?.job?.out ? <SizeChange before={done[0].file.size} after={done[0].job.out.blob.size} /> : ''}
                  label={done.length > 1 ? (canShareFiles() ? dl('Download all {n}', { n: done.length }) : dl('Download all {n} (.zip)', { n: done.length })) : dl('Download {format}', { format: done[0] ? TO_NAME[done[0].job!.to] : '' }).trim()}
                  disabled={!!working || !done.length}
                  onClick={() => (done.length > 1 ? void downloadAll() : done[0]?.job?.out && download(done[0].job.out.blob, done[0].job.out.name))}
                  secondary={done.length > 1 && selOut && !working ? <button type="button" className="link solo" onClick={() => download(selOut.blob, selOut.name)}>{t('Just {name}', { name: selOut.name })}</button> : undefined}
                />
              )}
            </div>

            <Panel>
              {groups.filter((g) => g.kind.family !== 'image').map((g) => (
                <Step key={g.id} title={groups.length > 1 ? g.label : t('Convert to')}>
                  <GroupFormat group={g} gifOk={!!caps?.videoDecode} onGif={() => setGifMode(true)} onMedia={setMediaMode} />
                </Step>
              ))}

              {groups.filter((g) => g.kind.family === 'image' && (chosen[g.id] || activeCombine)).map((g) => (
                <Step key={g.id} title={t('Format')}><FormatPicker group={g} value={activeCombine ? { combine: activeCombine } : { to: chosen[g.id] }} onPick={(p) => pickFormat(g, p)} /></Step>
              ))}

              {activeCombine && <CombinePanel kind={activeCombine} c={combine} entries={orderEntries} onMove={reorder} onRemove={remove} />}

              {!activeCombine && imageChosen && aiSupported() && <AiStep value={smart.background} onChange={setSmartEdit} note={sel?.src?.note} fill={fillField} />}

              {!activeCombine && imageChosen && (jobTargets.size > 0) && (
                <Step title={t('Adjust')}>
                  {warns.map((w) => <p key={w} className="warn-note">{w}</p>)}
                  <div className="adj">
                    {hasLossy ? (
                      <div className="fld"><span className="fld-row"><span>{t('Quality')} <b className="tnum">{Math.round(opts.quality * 100)}%</b></span></span>
                        <Slider value={opts.quality} min={0.1} max={1} step={0.01} snap={0.02} marks={QUALITY_MARKS} label={t('Quality')} valueText={t('{n} percent', { n: Math.round(opts.quality * 100) })} onChange={(v) => setOpt({ quality: v }, false)} onCommit={settle} />
                      </div>
                    ) : null}
                    {jobTargets.has('svg') && items.some((i) => i.orig) && <OptimizeFields value={opts.optimize ?? DEFAULT_OPTIMIZE} onChange={(optimize) => setOpt({ optimize }, true)} />}
                    {jobTargets.has('svg') && items.some((i) => !i.orig) && <TraceFields value={opts.trace ?? DEFAULT_TRACE} onChange={(trace, now) => setOpt({ trace }, now)} onCommit={settle} />}
                    {jobTargets.has('png') && <ColoursField value={opts.colors ?? 0} onChange={(v) => setOpt({ colors: v }, false)} onCommit={settle} />}
                    {!(svgOnly) && <SizeField rule={opts} dims={shownDims} many={items.length > 1} max={jobTargets.size === 1 && jobTargets.has('svg') ? 1 : maxBig} onChange={(r) => setOpt(r, false)} onCommit={settle} />}
                    {jobTargets.has('svg') && items.some((i) => !i.orig) && <TraceStyle value={opts.trace ?? DEFAULT_TRACE} onChange={(trace, now) => setOpt({ trace }, now)} />}
                    {!aiSupported() && fillField}
                    {hasDetails && (jobTargets.has('jpeg') || jobTargets.has('png')) && (
                      <Row label={t('Photo details')} info={t('Photos can carry the date, the camera and where they were taken. Remove leaves all of that out of the new file. Keep copies it over, so anyone you send the file to can see it. WebP files cannot keep them.')}>
                        <Segmented compact label={t('Photo details')} options={[{ value: 'remove', label: t('Remove') }, { value: 'keep', label: t('Keep') }]} value={opts.keepMeta ? 'keep' : 'remove'} onChange={(v) => setOpt({ keepMeta: v === 'keep' }, true)} />
                      </Row>
                    )}
                    {hasDetails && opts.keepMeta && hasGps && <small className="muted">{t('The new files include where the photos were taken.')}</small>}
                  </div>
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
