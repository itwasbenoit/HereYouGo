import type React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { download, formatBytes } from '../lib/files.ts'
import type { FileMeta } from '../lib/metadata.ts'
import { probeMedia, type Sink } from '../tools/media/convert.ts'
import { runMedia, type MediaRun } from '../tools/media/runner.ts'
import {
  BIG_RESULT, clampSettings, defaultSettings, estimateBytes, HEIGHTS, isVideoTarget, outputDims, outputName, sourceDims, STREAM_ABOVE, TARGETS,
  type Level, type MediaInfo, type MediaSettings, type Target,
} from '../tools/media/settings.ts'
import { isEdited } from '../tools/image-convert/edit.ts'
import { posterOf } from '../tools/video-gif/render.ts'
import { RangeSlider, Segmented, SizeChange } from '../ui/index.ts'
import { Stat, Stats, StageFrame } from '../ui/Stage.tsx'
import { DownloadBar } from './DownloadBar.tsx'
import { Cropper } from './Cropper.tsx'
import { Row, Stops } from './Fields.tsx'
import { FileBar } from './FileBar.tsx'
import { MediaFormat, type Pick } from './MediaFormat.tsx'
import { Panel, Step } from './Panel.tsx'
import type { StageItem } from './Stage.tsx'

export interface MediaSource { id: string; file: File; meta: FileMeta }
interface Out { url?: string; name: string; bytes: number; blob?: Blob; /** written straight to a file the person chose */ saved: boolean }
interface Entry { info?: MediaInfo; error?: string; s?: MediaSettings; progress?: number; out?: Out; failed?: string; /** the settings `out` was made from */ madeFrom?: string }

/** 83.4 -> "1:23.4" */
const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`
const secs = (t: number) => (t >= 60 ? `${Math.floor(t / 60)} min ${Math.round(t % 60)} s` : `${(Math.round(t * 10) / 10).toString()} s`)

type Picker = (o: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandle>

export function MediaBench({ sources, skipped, initial, gifOk, onGif, onAdd, onRemove, onBack }: {
  sources: MediaSource[]; skipped: number; /** a tool page's starting choice */ initial?: { target: Target; level?: Level }
  /** this browser can read video frames, so GIF is possible */ gifOk: boolean; onGif: () => void
  onAdd: (files: File[]) => void; onRemove: (id: string) => void; onBack?: () => void
}) {
  const [selId, setSelId] = useState<string>()
  const sel = sources.find((s) => s.id === selId) ?? sources[0]
  const [entries, setEntries] = useState<Record<string, Entry>>({})
  const [view, setView] = useState<'edit' | 'result'>('edit')
  const patch = useCallback((id: string, p: Partial<Entry>) => setEntries((m) => ({ ...m, [id]: { ...m[id], ...p } })), [])
  const e: Entry = (sel && entries[sel.id]) || {}
  const s = e.s, info = e.info

  // ---- reading each file ----------------------------------------------------------------------------------------
  const probed = useRef(new Set<string>())
  useEffect(() => {
    for (const v of sources) {
      if (probed.current.has(v.id)) continue
      probed.current.add(v.id)
      probeMedia(v.file).then(
        (i) => setEntries((m) => ({ ...m, [v.id]: { ...m[v.id], info: i, s: defaultSettings(i, initial?.target, initial?.level) } })),
        (err: Error) => patch(v.id, { error: err.message }),
      )
    }
  }, [sources, patch, initial])

  const [posters, setPosters] = useState<Record<string, string>>({})
  const posterStarted = useRef(new Set<string>())
  const posterUrls = useRef<string[]>([])
  useEffect(() => {
    for (const v of sources) {
      if (posterStarted.current.has(v.id) || v.meta.kind.family !== 'video') continue
      posterStarted.current.add(v.id)
      void posterOf(v.file).then((b) => { if (!b) return; const u = URL.createObjectURL(b); posterUrls.current.push(u); setPosters((m) => ({ ...m, [v.id]: u })) })
    }
  }, [sources])
  useEffect(() => () => posterUrls.current.forEach((u) => URL.revokeObjectURL(u)), [])

  // ---- the file on screen ---------------------------------------------------------------------------------------
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    if (!sel) return
    const u = URL.createObjectURL(sel.file); setSrc(u); setView('edit')
    return () => URL.revokeObjectURL(u)
  }, [sel?.file]) // eslint-disable-line react-hooks/exhaustive-deps
  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null)
  const startKey = s?.start
  useEffect(() => { const p = player.current; if (p && startKey !== undefined && p.readyState > 0 && view === 'edit') p.currentTime = startKey }, [startKey, src, view])
  const keepInside = () => { const p = player.current; if (p && s && view === 'edit' && p.currentTime >= s.end) { p.pause(); p.currentTime = s.start } }

  // ---- converting -----------------------------------------------------------------------------------------------
  // Same as photos and GIFs: the result is made while you edit and shown under "Result". The one exception is a job big
  // enough that it should start when you say so (and, where the browser allows, save straight to a file you pick).
  const run = useRef<{ id: string; go: MediaRun } | null>(null)
  const lock = useRef<{ release: () => Promise<void> } | null>(null)
  const urls = useRef(new Set<string>())
  useEffect(() => () => { run.current?.go.cancel(); urls.current.forEach((u) => URL.revokeObjectURL(u)) }, [])
  const key = s ? JSON.stringify(s) : ''
  const busy = e.progress !== undefined
  const estimate = info && s ? estimateBytes(info, s) : 0
  // Converting a video is slow work, so it starts when you press the button (never while you are still choosing).
  const bigOut = estimate > STREAM_ABOVE
  const canPick = typeof window !== 'undefined' && 'showSaveFilePicker' in window

  const forget = (o?: Out) => { if (o?.url) { URL.revokeObjectURL(o.url); urls.current.delete(o.url) } }

  const start = async (id: string, file: File, settings: MediaSettings, mediaInfo: MediaInfo, madeFrom: string, sink: Sink, name: string) => {
    run.current?.go.cancel()
    patch(id, { progress: 0, failed: undefined })
    try { lock.current = (await (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen')) ?? null } catch { lock.current = null }
    const go = runMedia(file, settings, mediaInfo, sink, (f) => patch(id, { progress: f }))
    run.current = { id, go }
    try {
      const r = await go.promise
      const url = r.blob ? URL.createObjectURL(r.blob) : undefined
      if (url) urls.current.add(url)
      setEntries((m) => { forget(m[id]?.out); return { ...m, [id]: { ...m[id], progress: undefined, madeFrom, out: { url, blob: r.blob, bytes: r.bytes, saved: r.saved, name: sink.kind === 'file' ? sink.handle.name : name } } } })
      setView('result')
    } catch (err) {
      if ((err as Error & { code?: string }).code !== 'cancelled') patch(id, { progress: undefined, failed: (err as Error).message })
    } finally { void lock.current?.release().catch(() => {}); lock.current = null; if (run.current?.go === go) run.current = null }
  }

  // On the tap. A big result is chosen as a file first, while the tap still counts, so it goes straight to disk.
  const convertNow = async () => {
    if (!sel || !s || !info || run.current) return
    const name = outputName(sel.file.name, s.target)
    let sink: Sink = { kind: 'buffer' }
    const picker = (window as unknown as { showSaveFilePicker?: Picker }).showSaveFilePicker
    if (picker && bigOut) {
      try {
        const t = TARGETS[s.target]
        sink = { kind: 'file', handle: await picker.call(window, { suggestedName: name, types: [{ description: t.label, accept: { [t.mime]: [`.${t.ext}`] } }] }) }
      } catch (err) { if ((err as Error).name === 'AbortError') return /* they changed their mind */ }
    }
    void start(sel.id, sel.file, s, info, key, sink, name)
  }
  const cancel = () => run.current?.go.cancel()

  const change = (p: Partial<MediaSettings>) => {
    if (!sel || !info || !s) return
    setView('edit') // the picture on screen is the one you are changing
    patch(sel.id, { s: clampSettings({ ...s, ...p }, info) })
  }
  const pickFormat = (to: Pick) => {
    if (!info || !s) return
    if (to === 'gif') return onGif()
    change({ target: to, level: to === 'wav' ? 'keep' : to === 'm4a' ? (info.audio?.codec === 'aac' ? 'keep' : 'balanced') : s.level === 'keep' && !isVideoTarget(to) ? 'balanced' : s.level })
  }

  // ---- numbers for the panel ------------------------------------------------------------------------------------
  const out = e.out
  const stale = !!out && e.madeFrom !== key
  const video = !!s && isVideoTarget(s.target)
  const dims = info && s && video ? outputDims(info, s) : undefined
  const edited = !!s && isEdited(s.edit)
  const baseH = info?.video && s ? sourceDims(info, s)[1] : 0
  const heights = useMemo(() => HEIGHTS.filter((h) => h < baseH), [baseH])
  const showingResult = view === 'result' && !!out

  const items: StageItem[] = sources.map((v) => {
    const x = entries[v.id]
    return { id: v.id, name: v.file.name, size: v.file.size, meta: v.meta, preview: posters[v.id] ? ({ url: posters[v.id] } as StageItem['preview']) : undefined, status: x?.progress !== undefined ? 'working' : x?.out && x.madeFrom === JSON.stringify(x.s) ? 'done' : x?.failed ? 'error' : 'idle' }
  })

  const isVideoFile = !!info?.video
  const media = (url: string | undefined, label: string, onTime?: () => void) => {
    if (!url) return null
    const common = { src: url, controls: true, preload: 'metadata' as const, onTimeUpdate: onTime, 'aria-label': label, onLoadedMetadata: () => { if (player.current && s && onTime) player.current.currentTime = s.start } }
    // what you are listening to is a sound when the result is only sound; otherwise it is the file itself
    return (showingResult ? video : isVideoFile) ? <video key={url} ref={player} playsInline {...common} /> : <audio key={url} ref={player} {...common} />
  }

  /** The playing video, in whatever turn the crop screen gives it. It loops inside the chosen part. */
  const clip = (style: React.CSSProperties) => sel && (
    <video ref={player} src={src} style={style} muted autoPlay loop playsInline preload="auto" onTimeUpdate={keepInside} onLoadedMetadata={() => { if (player.current && s) player.current.currentTime = s.start }} aria-label={`Preview of ${sel.file.name}`} />
  )
  const cropping = !!info?.video && !!s && video && !showingResult && !e.error

  const stage = !sel ? null : (
    <StageFrame
      top={
        <FileBar
          items={items} selected={sel.id} title={showingResult ? out.name : sel.file.name}
          onSelect={setSelId} onRemove={onRemove} onAdd={onAdd}
          stats={
            <Stats id={showingResult ? 'out' : 'in'}>
              {info?.video && <Stat label="Dimensions"><b>{showingResult && dims ? `${dims[0]} × ${dims[1]}` : `${info.video.width} × ${info.video.height}`}</b></Stat>}
              {info && <Stat label="Length"><b>{secs(showingResult && s ? s.end - s.start : info.duration)}</b></Stat>}
              <Stat label="File size"><SizeChange before={showingResult ? out.bytes : sel.file.size} /></Stat>
            </Stats>
          }
          aside={out && !out.saved ? (
            <div className="seg" role="group" aria-label="View">
              <button type="button" aria-pressed={view === 'edit'} onClick={() => setView('edit')}>Edit</button>
              <button type="button" aria-pressed={view === 'result'} onClick={() => setView('result')}>Result</button>
            </div>
          ) : undefined}
          extra={<>
            {skipped > 0 && <p className="stage-note">{skipped} {skipped === 1 ? 'file was' : 'files were'} left out: only videos and sound go here.</p>}
            {onBack && <button type="button" className="link solo stage-note" onClick={onBack}>← Back</button>}
          </>}
        />
      }
    >
      {cropping && info?.video && s ? (
        <Cropper key={sel.id} media={clip} width={info.video.width} height={info.video.height} edit={s.edit} busy={busy} onChange={(ed) => change({ edit: ed })} />
      ) : (
        <div className={`canvas media${(showingResult ? video : isVideoFile) ? '' : ' sound'}`}>
          {e.error ? <div className="nopreview"><b>Oops</b><span>{e.error}</span></div>
            : showingResult && out.saved ? <div className="nopreview"><b>Saved</b><span>{out.name} is on your device ({formatBytes(out.bytes)}).</span></div>
            : showingResult ? media(out.url, `Result: ${out.name}`)
            : media(src, `Preview of ${sel.file.name}`, keepInside)}
          {busy && <div className="canvas-busy" role="status"><span className="spin" aria-hidden="true" />Converting… {Math.round((e.progress ?? 0) * 100)}%</div>}
        </div>
      )}
      {e.failed && <p className="warn-note" role="alert">{e.failed}</p>}
    </StageFrame>
  )

  const targetLabel = s ? TARGETS[s.target].label : ''
  const note = s && info && !busy && (
    !canPick && bigOut && estimate > BIG_RESULT ? `The ${targetLabel} will be about ${formatBytes(estimate)}. This browser keeps it in memory while it works, so it may fail on a phone or a small computer. Chrome and Edge can save straight to disk, or you can make it smaller first.`
    : s.level === 'keep' && isVideoTarget(s.target) && (s.start > 0.001 || s.end < info.duration - 0.001) ? 'With "Keep" the video is cut at the nearest key moment, so it can start a little early. Pick another quality to cut exactly.'
    : undefined)
  const working = busy ? <span className="dl-wait"><span className="spin" aria-hidden="true" />Converting… {Math.round((e.progress ?? 0) * 100)}%</span> : null

  return (
    <main className="bench">
      <p className="sr-only" aria-live="polite">{busy ? 'Converting' : out && !stale ? `${targetLabel} ready, ${formatBytes(out.bytes)}` : ''}</p>
      <div className="bench-grid">
        <div className="stage-col">
          {stage}
          {sel && (
            <DownloadBar
              summary={working
                ?? (!info && !e.error ? <span className="dl-wait"><span className="spin" aria-hidden="true" />Reading your file…</span>
                : out && !stale ? (out.saved ? <span className="dl-sum-t">Saved · <SizeChange before={sel.file.size} after={out.bytes} /></span> : <SizeChange before={sel.file.size} after={out.bytes} />)
                : info && !e.error ? <span className="dl-sum-t">About <SizeChange before={sel.file.size} after={estimate} /></span>
                : '')}
              label={!out || stale ? (canPick && bigOut ? `Save ${targetLabel}…` : `Convert to ${targetLabel}`) : out?.saved ? 'Saved' : `Download ${targetLabel}`}
              disabled={!out || stale ? !info || !!e.error || busy : !out?.blob || busy || stale}
              onClick={() => (!out || stale ? void convertNow() : out?.blob && download(out.blob, out.name))}
              secondary={busy ? <button type="button" className="link solo" onClick={cancel}>Cancel</button> : undefined}
              note={note ? <p className="warn-note">{note}</p> : undefined}
            />
          )}
        </div>
        <Panel>
          {s && info && (
            <>
              <Step title="Which part">
                <div className="adj roomy">
                  <div className="fld"><span className="fld-row"><span>Keep <b className="tnum">{clock(s.start)} – {clock(s.end)}</b></span>
                    <span className="fld-aside tnum"><b>{secs(s.end - s.start)}</b></span></span>
                    <RangeSlider value={{ start: s.start, end: s.end }} limits={{ min: 0, max: info.duration, minSpan: Math.min(0.5, info.duration), maxSpan: Infinity }} labels={['0:00', clock(info.duration).replace(/\.\d$/, '')]} text={(v) => `${secs(v)} into the file`} onChange={(r) => change(r)} />
                  </div>
                </div>
              </Step>

              {(video || s.target === 'mp3' || s.target === 'm4a') && (
                <Step title="Size and quality">
                  <div className="adj roomy">
                    {video && heights.length > 0 && dims && (
                      <div className="fld"><span className="fld-row"><span>Resolution <b className="tnum">{dims[1]}p</b></span>
                        <span className="fld-aside tnum">{dims[0]} × {dims[1]}</span></span>
                        <Stops label="Resolution" stops={[...heights].reverse().concat(baseH)} value={s.height || baseH} text={(v) => `${v}p`} onChange={(v) => change({ height: v >= baseH ? 0 : v, level: s.level === 'keep' && v < baseH ? 'balanced' : s.level })} />
                      </div>
                    )}
                    <Row label="Quality">
                      <Segmented compact label="Quality" options={[
                        { value: 'small' as Level, label: 'Small' }, { value: 'balanced' as Level, label: 'Balanced' }, { value: 'high' as Level, label: 'High' },
                        ...((video && !s.height && !edited) || s.target === 'm4a' ? [{ value: 'keep' as Level, label: 'Keep', title: 'Copies it as it is when it can: fast, nothing lost' }] : []),
                      ]} value={s.level} onChange={(v) => change({ level: v })} />
                    </Row>
                    {video && info.audio && (
                      <Row label="Sound">
                        <Segmented compact label="Sound" options={[{ value: 'on', label: 'Keep' }, { value: 'off', label: 'Remove' }]} value={s.mute ? 'off' : 'on'} onChange={(v) => change({ mute: v === 'off' })} />
                      </Row>
                    )}
                  </div>
                </Step>
              )}

              <Step title="Format">
                <MediaFormat value={s.target} hasPicture={!!info.video} gifOk={gifOk} audioCodec={info.audio?.codec} onPick={pickFormat} />
              </Step>
            </>
          )}
        </Panel>
      </div>
    </main>
  )
}
