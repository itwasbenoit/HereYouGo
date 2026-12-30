import { clock } from '../lib/names.ts'
import type React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { download, formatBytes } from '../lib/files.ts'
import type { FileMeta } from '../lib/metadata.ts'
import { probeMedia, type Sink } from '../tools/media/convert.ts'
import { useJobs, wakeLock } from './useJobs.ts'
import { runMedia } from '../tools/media/runner.ts'
import {
  BIG_RESULT, clampSettings, defaultSettings, estimateBytes, HEIGHTS, isVideoTarget, outputDims, outputName, sourceDims, STREAM_ABOVE, TARGETS,
  type Level, type MediaInfo, type MediaSettings, type Target,
} from '../tools/media/settings.ts'
import { isEdited } from '../tools/image-convert/edit.ts'
import { posterOf } from '../tools/video-gif/render.ts'
import { RangeSlider, Segmented, SizeChange } from '../ui/index.ts'
import { Stat, Stats, StageFrame } from '../ui/Stage.tsx'
import { DownloadBar, dl } from './DownloadBar.tsx'
import { Cropper } from './Cropper.tsx'
import { Row, Stops } from './Fields.tsx'
import { FileBar } from './FileBar.tsx'
import { MediaFormat, type Pick } from './MediaFormat.tsx'
import { BenchCrumb } from './BenchCrumb.tsx'
import { Panel, Step } from './Panel.tsx'
import type { StageItem } from './Stage.tsx'
import { t } from '../i18n/index.ts'

export interface MediaSource { id: string; file: File; meta: FileMeta }
interface Out { url?: string; name: string; bytes: number; blob?: Blob; /** written straight to a file the person chose */ saved: boolean }
interface Entry { info?: MediaInfo; error?: string; s?: MediaSettings }

const secs = (sec: number) => (sec >= 60 ? t('{m} min {s} s', { m: Math.floor(sec / 60), s: Math.round(sec % 60) }) : t('{n} s', { n: (Math.round(sec * 10) / 10).toString() }))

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
  const { board, jobs } = useJobs<Out>({ release: (o) => { if (o.url) URL.revokeObjectURL(o.url) }, keepAwake: wakeLock })
  const j = (sel && jobs[sel.id]) || {}
  const anyBusy = Object.values(jobs).some((x) => x.progress !== undefined)
  const key = s ? JSON.stringify(s) : ''
  const busy = j.progress !== undefined
  const estimate = info && s ? estimateBytes(info, s) : 0
  // Converting a video is slow work, so it starts when you press the button (never while you are still choosing).
  const bigOut = estimate > STREAM_ABOVE
  const canPick = typeof window !== 'undefined' && 'showSaveFilePicker' in window

  const start = (id: string, file: File, settings: MediaSettings, mediaInfo: MediaInfo, madeFrom: string, sink: Sink, name: string) =>
    board.start(id, madeFrom, async ({ report, onCancel }) => {
      const go = runMedia(file, settings, mediaInfo, sink, report)
      onCancel(go.cancel)
      const r = await go.promise
      return { url: r.blob ? URL.createObjectURL(r.blob) : undefined, blob: r.blob, bytes: r.bytes, saved: r.saved, name: sink.kind === 'file' ? sink.handle.name : name }
    }).then(() => { if (board.fresh(id, madeFrom)) setView('result') })

  // On the tap. A big result is chosen as a file first, while the tap still counts, so it goes straight to disk.
  const convertNow = async () => {
    if (!sel || !s || !info || anyBusy) return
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
  const cancel = () => board.cancel()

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
  const out = j.out
  const stale = !!out && j.madeFrom !== key
  const video = !!s && isVideoTarget(s.target)
  const dims = info && s && video ? outputDims(info, s) : undefined
  const edited = !!s && isEdited(s.edit)
  const baseH = info?.video && s ? sourceDims(info, s)[1] : 0
  const heights = useMemo(() => HEIGHTS.filter((h) => h < baseH), [baseH])
  const showingResult = view === 'result' && !!out

  const items: StageItem[] = sources.map((v) => {
    const x = entries[v.id]
    return { id: v.id, name: v.file.name, size: v.file.size, meta: v.meta, preview: posters[v.id] ? ({ url: posters[v.id] } as StageItem['preview']) : undefined, status: jobs[v.id]?.progress !== undefined ? 'working' : board.fresh(v.id, JSON.stringify(x?.s)) ? 'done' : jobs[v.id]?.failed ? 'error' : 'idle' }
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
    <video ref={player} src={src} style={style} muted autoPlay loop playsInline preload="auto" onTimeUpdate={keepInside} onLoadedMetadata={() => { if (player.current && s) player.current.currentTime = s.start }} aria-label={t('Preview of {name}', { name: sel.file.name })} />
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
              {info?.video && <Stat label={t('Dimensions')}><b>{showingResult && dims ? `${dims[0]} × ${dims[1]}` : `${info.video.width} × ${info.video.height}`}</b></Stat>}
              {info && <Stat label={t('Length')}><b>{secs(showingResult && s ? s.end - s.start : info.duration)}</b></Stat>}
              <Stat label={t('File size')}><SizeChange before={showingResult ? out.bytes : sel.file.size} /></Stat>
            </Stats>
          }
          aside={out && !out.saved ? (
            <div className="seg" role="group" aria-label={t('View')}>
              <button type="button" aria-pressed={view === 'edit'} onClick={() => setView('edit')}>{t('Edit')}</button>
              <button type="button" aria-pressed={view === 'result'} onClick={() => setView('result')}>{t('Result')}</button>
            </div>
          ) : undefined}
          extra={<>
          </>}
        />
      }
    >
      {cropping && info?.video && s ? (
        <Cropper key={sel.id} media={clip} width={info.video.width} height={info.video.height} edit={s.edit} busy={busy} onChange={(ed) => change({ edit: ed })} />
      ) : (
        <div className={`canvas media${(showingResult ? video : isVideoFile) ? '' : ' sound'}`}>
          {e.error ? <div className="nopreview"><b>{t('Oops')}</b><span>{e.error}</span></div>
            : showingResult && out.saved ? <div className="nopreview"><b>{t('Saved')}</b><span>{t('{name} is on your device ({size}).', { name: out.name, size: formatBytes(out.bytes) })}</span></div>
            : showingResult ? media(out.url, t('Result: {name}', { name: out.name }))
            : media(src, t('Preview of {name}', { name: sel.file.name }), keepInside)}
          {busy && <div className="canvas-busy" role="status"><span className="spin" aria-hidden="true" />{t('Converting… {pct}%', { pct: Math.round((j.progress ?? 0) * 100) })}</div>}
        </div>
      )}
      {j.failed && <p className="warn-note" role="alert">{j.failed}</p>}
    </StageFrame>
  )

  const targetLabel = s ? TARGETS[s.target].label : ''
  const note = s && info && !busy && (
    !canPick && bigOut && estimate > BIG_RESULT ? t('The {format} will be about {size}. This browser keeps it in memory while it works, so it may fail on a phone or a small computer. Chrome and Edge can save straight to disk, or you can make it smaller first.', { format: targetLabel, size: formatBytes(estimate) })
    : s.level === 'keep' && isVideoTarget(s.target) && (s.start > 0.001 || s.end < info.duration - 0.001) ? t('With "Keep" the video is cut at the nearest key moment, so it can start a little early. Pick another quality to cut exactly.')
    : undefined)
  const working = busy ? <span className="dl-wait"><span className="spin" aria-hidden="true" />{t('Converting… {pct}%', { pct: Math.round((j.progress ?? 0) * 100) })}</span> : null

  return (
    <main className="bench">
      <BenchCrumb onBack={onBack} skipped={skipped} />
      <p className="sr-only" aria-live="polite">{busy ? t('Converting') : out && !stale ? t('{format} ready, {size}', { format: targetLabel, size: formatBytes(out.bytes) }) : ''}</p>
      <div className="bench-grid">
        <div className="stage-col">
          {stage}
          {sel && (
            <DownloadBar
              summary={working
                ?? (!info && !e.error ? <span className="dl-wait"><span className="spin" aria-hidden="true" />{t('Reading your file…')}</span>
                : out && !stale ? (out.saved ? <span className="dl-sum-t">{t('Saved ·')} <SizeChange before={sel.file.size} after={out.bytes} /></span> : <SizeChange before={sel.file.size} after={out.bytes} />)
                : info && !e.error ? <span className="dl-sum-t">{t('About')} <SizeChange before={sel.file.size} after={estimate} /></span>
                : '')}
              label={!out || stale ? (canPick && bigOut ? t('Save {format}…', { format: targetLabel }) : t('Convert to {format}', { format: targetLabel })) : out?.saved ? t('Saved') : dl('Download {format}', { format: targetLabel })}
              disabled={!out || stale ? !info || !!e.error || busy : !out?.blob || busy || stale}
              onClick={() => (!out || stale ? void convertNow() : out?.blob && download(out.blob, out.name))}
              secondary={busy ? <button type="button" className="link solo" onClick={cancel}>{t('Cancel')}</button> : undefined}
              note={note ? <p className="warn-note">{note}</p> : undefined}
            />
          )}
        </div>
        <Panel>
          {s && info && (
            <>
              <Step title={t('Which part')}>
                <div className="adj roomy">
                  <div className="fld"><span className="fld-row"><span>{t('Keep')} <b className="tnum">{clock(s.start)} – {clock(s.end)}</b></span>
                    <span className="fld-aside tnum"><b>{secs(s.end - s.start)}</b></span></span>
                    <RangeSlider value={{ start: s.start, end: s.end }} limits={{ min: 0, max: info.duration, minSpan: Math.min(0.5, info.duration), maxSpan: Infinity }} labels={['0:00', clock(info.duration).replace(/\.\d$/, '')]} text={(v) => t('{time} into the file', { time: secs(v) })} onChange={(r) => change(r)} />
                  </div>
                </div>
              </Step>

              {(video || s.target === 'mp3' || s.target === 'm4a') && (
                <Step title={t('Size and quality')}>
                  <div className="adj roomy">
                    {video && heights.length > 0 && dims && (
                      <div className="fld"><span className="fld-row"><span>{t('Resolution')} <b className="tnum">{dims[1]}p</b></span>
                        <span className="fld-aside tnum">{dims[0]} × {dims[1]}</span></span>
                        <Stops label={t('Resolution')} stops={[...heights].reverse().concat(baseH)} value={s.height || baseH} text={(v) => `${v}p`} onChange={(v) => change({ height: v >= baseH ? 0 : v, level: s.level === 'keep' && v < baseH ? 'balanced' : s.level })} />
                      </div>
                    )}
                    <Row label={t('Quality')}>
                      <Segmented compact label={t('Quality')} options={[
                        { value: 'small' as Level, label: t('Small') }, { value: 'balanced' as Level, label: t('Balanced') }, { value: 'high' as Level, label: t('High') },
                        ...((video && !s.height && !edited) || s.target === 'm4a' ? [{ value: 'keep' as Level, label: t('Keep'), title: t('Copies it as it is when it can: fast, nothing lost') }] : []),
                      ]} value={s.level} onChange={(v) => change({ level: v })} />
                    </Row>
                    {video && info.audio && (
                      <Row label={t('Sound')}>
                        <Segmented compact label={t('Sound')} options={[{ value: 'on', label: t('Keep') }, { value: 'off', label: t('Remove') }]} value={s.mute ? 'off' : 'on'} onChange={(v) => change({ mute: v === 'off' })} />
                      </Row>
                    )}
                  </div>
                </Step>
              )}

              <Step title={t('Format')}>
                <MediaFormat value={s.target} hasPicture={!!info.video} gifOk={gifOk} audioCodec={info.audio?.codec} onPick={pickFormat} />
              </Step>
            </>
          )}
        </Panel>
      </div>
    </main>
  )
}
