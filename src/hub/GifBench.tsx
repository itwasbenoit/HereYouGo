import type React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { download, formatBytes } from '../lib/files.ts'
import { baseName, clock } from '../lib/names.ts'
import type { FileMeta } from '../lib/metadata.ts'
import { useJobs } from './useJobs.ts'
import { runGif } from '../tools/video-gif/runner.ts'
import { posterOf, probeVideo, type VideoInfo } from '../tools/video-gif/render.ts'
import {
  clampSettings, sourceSize, defaultSettings, FPS_STOPS, frameTimes, MAX_WIDTH, outputSize, SPEEDS, WIDTHS,
  type GifSettings,
} from '../tools/video-gif/settings.ts'
import { RangeSlider, Segmented, SizeChange } from '../ui/index.ts'
import { Stat, Stats, StageFrame } from '../ui/Stage.tsx'
import { DownloadBar, dl } from './DownloadBar.tsx'
import { FileBar } from './FileBar.tsx'
import { Cropper } from './Cropper.tsx'
import { MediaFormat, type Pick } from './MediaFormat.tsx'
import { GifLookFields, Row, Stops } from './Fields.tsx'
import { BenchCrumb } from './BenchCrumb.tsx'
import { Panel, Step } from './Panel.tsx'
import type { StageItem } from './Stage.tsx'
import { t } from '../i18n/index.ts'

export interface VideoSource { id: string; file: File; meta: FileMeta }
interface Out { url: string; blob: Blob; name: string; w: number; h: number; frames: number; seconds: number }
interface Entry { info?: VideoInfo; error?: string; s?: GifSettings }

const base = (name: string) => baseName(name, 'video')
const secs = (sec: number) => t('{n} s', { n: (Math.round(sec * 10) / 10).toString() })

/** One-tap starting points: the three sizes people ask for. */
const PRESETS: { id: string; label: string; patch: Partial<GifSettings> }[] = [
  { id: 'small', label: t('Small'), patch: { width: 320, fps: 10, colors: 64, detail: 'small' } },
  { id: 'medium', label: t('Medium'), patch: { width: 480, fps: 12, colors: 256, detail: 'balanced' } },
  { id: 'large', label: t('Large'), patch: { width: 640, fps: 15, colors: 256, detail: 'full' } },
]

export function GifBench({ sources, skipped, onFormat, onAdd, onRemove, onBack }: {
  sources: VideoSource[]; skipped: number; /** another format was picked at the end of the panel */ onFormat: (to: Exclude<Pick, 'gif'>) => void; onAdd: (files: File[]) => void; onRemove: (id: string) => void; onBack?: () => void
}) {
  const [selId, setSelId] = useState<string>()
  const sel = sources.find((s) => s.id === selId) ?? sources[0]
  const [entries, setEntries] = useState<Record<string, Entry>>({})
  const [view, setView] = useState<'edit' | 'gif'>('edit')
  const patch = useCallback((id: string, p: Partial<Entry>) => setEntries((m) => ({ ...m, [id]: { ...m[id], ...p } })), [])
  const e: Entry = (sel && entries[sel.id]) || {}
  const s = e.s

  // ---- reading each video ---------------------------------------------------------------------------------------
  const probed = useRef(new Set<string>())
  useEffect(() => {
    for (const v of sources) {
      if (probed.current.has(v.id)) continue
      probed.current.add(v.id)
      probeVideo(v.file).then(
        (info) => setEntries((m) => ({ ...m, [v.id]: { ...m[v.id], info, s: defaultSettings(info.duration, info.width) } })),
        (err: Error) => patch(v.id, { error: err.message }),
      )
    }
  }, [sources, patch])

  // a small still of each video for its file card
  const [posters, setPosters] = useState<Record<string, string>>({})
  const posterStarted = useRef(new Set<string>())
  const posterUrls = useRef<string[]>([])
  useEffect(() => {
    for (const v of sources) {
      if (posterStarted.current.has(v.id)) continue
      posterStarted.current.add(v.id)
      void posterOf(v.file).then((b) => { if (!b) return; const u = URL.createObjectURL(b); posterUrls.current.push(u); setPosters((m) => ({ ...m, [v.id]: u })) })
    }
  }, [sources])
  useEffect(() => () => posterUrls.current.forEach((u) => URL.revokeObjectURL(u)), [])

  // ---- the clip on screen ---------------------------------------------------------------------------------------
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    if (!sel) return
    const u = URL.createObjectURL(sel.file); setSrc(u); setView('edit')
    return () => URL.revokeObjectURL(u)
  }, [sel?.file]) // eslint-disable-line react-hooks/exhaustive-deps
  const video = useRef<HTMLVideoElement>(null)
  // loop inside the chosen part, and jump to its start whenever it moves
  const startKey = s ? s.start : undefined
  useEffect(() => { const v = video.current; if (v && startKey !== undefined && v.readyState > 0) v.currentTime = startKey }, [startKey, src])
  const loopClip = () => { const v = video.current; if (v && s && v.currentTime >= s.end) v.currentTime = s.start }

  // ---- making the GIF -------------------------------------------------------------------------------------------
  const { board, jobs } = useJobs<Out>({ release: (o) => URL.revokeObjectURL(o.url) })
  const j = (sel && jobs[sel.id]) || {}
  const key = s ? JSON.stringify(s) : ''
  const make = (id: string, file: File, settings: GifSettings, madeFrom: string) => {
    board.cancel() // one GIF at a time
    void board.start(id, madeFrom, async ({ report, onCancel }) => {
      const go = runGif(file, settings, (f, phase) => report(phase === 'colours' ? f * 0.15 : 0.15 + f * 0.85))
      onCancel(go.cancel)
      const r = await go.promise
      return { url: URL.createObjectURL(r.blob), blob: r.blob, name: `${base(file.name)}.gif`, w: r.width, h: r.height, frames: r.frames, seconds: r.seconds }
    }).then(() => { if (board.fresh(id, madeFrom)) setView('gif') })
  }
  const cancel = () => { if (sel) board.cancel(sel.id) }

  const change = (p: Partial<GifSettings>) => {
    if (!sel || !e.info || !s) return
    setView('edit') // the picture on screen is the one you are changing
    patch(sel.id, { s: clampSettings({ ...s, ...p }, e.info.duration, e.info.width) })
  }

  // ---- numbers for the panel ------------------------------------------------------------------------------------
  const info = e.info
  const [srcW, srcH] = info && s ? sourceSize(info.width, info.height, s) : [0, 0]
  const dims = info && s ? outputSize(srcW, srcH, s.width) : undefined
  const frames = s ? frameTimes(s).length : 0
  const span = s ? s.end - s.start : 0
  const widthStops = useMemo(() => srcW ? [...new Set([...WIDTHS.filter((w) => w < Math.min(srcW, MAX_WIDTH)), Math.min(srcW, MAX_WIDTH)])] : WIDTHS, [srcW])
  const fpsStops = FPS_STOPS
  const busy = j.progress !== undefined
  const out = j.out
  const stale = !!out && j.madeFrom !== key
  const preset = s && PRESETS.find((p) => (Object.entries(p.patch) as [keyof GifSettings, unknown][]).every(([k, v]) => k === 'width' ? Math.min(v as number, info?.width ?? 9999) === s.width : s[k] === v))
  const gifOnScreen = view === 'gif' && !!out

  const items: StageItem[] = sources.map((v) => {
    const x = entries[v.id]
    return { id: v.id, name: v.file.name, size: v.file.size, meta: v.meta, preview: posters[v.id] ? ({ url: posters[v.id] } as StageItem['preview']) : undefined, status: jobs[v.id]?.progress !== undefined ? 'working' : board.fresh(v.id, JSON.stringify(x?.s)) ? 'done' : 'idle' }
  })

  /** The playing video, in whatever turn the crop screen gives it. It loops inside the chosen part. */
  const clip = (style: React.CSSProperties) => sel && (
    <video ref={video} src={src} style={style} muted autoPlay loop playsInline preload="auto" onTimeUpdate={loopClip} onLoadedMetadata={() => { if (video.current && s) video.current.currentTime = s.start }} aria-label={t('Preview of {name}', { name: sel.file.name })} />
  )

  const stage = !sel ? null : (
    <StageFrame
      top={
        <FileBar
          items={items} selected={sel.id} title={gifOnScreen ? out.name : sel.file.name}
          onSelect={setSelId} onRemove={onRemove} onAdd={onAdd}
          stats={
        <Stats id={gifOnScreen ? 'gif' : 'video'}>
          {info && <Stat label={t('Dimensions')}><b>{gifOnScreen ? `${out.w} × ${out.h}` : `${info.width} × ${info.height}`}</b></Stat>}
          {info && <Stat label={t('Length')}><b>{gifOnScreen ? secs(out.seconds) : secs(info.duration)}</b></Stat>}
          <Stat label={t('File size')}><SizeChange before={gifOnScreen ? out.blob.size : sel.file.size} /></Stat>
        </Stats>
          }
          aside={out ? (
            <div className="seg" role="group" aria-label={t('View')}>
              <button type="button" aria-pressed={view === 'edit'} onClick={() => setView('edit')}>{t('Edit')}</button>
              <button type="button" aria-pressed={view === 'gif'} onClick={() => setView('gif')}>{t('Result')}</button>
            </div>
          ) : undefined}
          extra={<>
          </>}
        />
      }
    >
      {gifOnScreen || e.error || !info || !s ? (
        <div className="canvas">
          {e.error ? <div className="nopreview"><b>{t('Oops')}</b><span>{e.error}</span></div>
            : gifOnScreen ? <img src={out.url} alt={t('Preview of {name}', { name: out.name })} />
            : <>{clip({})}</>}
          {busy && <div className="canvas-busy" role="status"><span className="spin" aria-hidden="true" />{t('Making your GIF… {pct}%', { pct: Math.round((j.progress ?? 0) * 100) })}</div>}
        </div>
      ) : (
        <Cropper key={sel.id} media={clip} width={info.width} height={info.height} edit={s.edit} busy={busy} onChange={(ed) => change({ edit: ed })} />
      )}
      {j.failed && <p className="warn-note" role="alert">{j.failed}</p>}
    </StageFrame>
  )

  return (
    <main className="bench">
      <BenchCrumb onBack={onBack} skipped={skipped} />
      <p className="sr-only" aria-live="polite">{busy ? t('Making your GIF') : out && !stale ? t('GIF ready, {size}', { size: formatBytes(out.blob.size) }) : ''}</p>
      <div className="bench-grid">
        <div className="stage-col">
          {stage}
          {sel && (
            <DownloadBar
              summary={busy ? <span className="dl-wait"><span className="spin" aria-hidden="true" />{t('Making your GIF… {pct}%', { pct: Math.round((j.progress ?? 0) * 100) })}</span>
                : !info && !e.error ? <span className="dl-wait"><span className="spin" aria-hidden="true" />{t('Reading your video…')}</span>
                : out && !stale ? <SizeChange before={sel.file.size} after={out.blob.size} />
                : <SizeChange before={sel.file.size} />}
              label={!out || stale ? t('Make GIF') : dl('Download GIF')}
              disabled={!out || stale ? !info || !!e.error || busy : busy}
              onClick={() => (!out || stale ? (make(sel.id, sel.file, s!, key)) : download(out.blob, out.name))}
              secondary={busy ? <button type="button" className="link solo" onClick={cancel}>{t('Cancel')}</button> : undefined}
              note={out && out.blob.size > 15 * 1024 * 1024 ? <p className="warn-note">{t('This GIF is large ({size}). Many sites and chat apps refuse files over 10 to 15 MB. Try Small, fewer colours, or a shorter clip.', { size: formatBytes(out.blob.size) })}</p> : undefined}
            />
          )}
        </div>
        <Panel>
          {s && info && (
            <>
              <Step title={t('Which part')}>
                <div className="adj roomy">
                  <div className="fld"><span className="fld-row"><span>{t('Clip')} <b className="tnum">{clock(s.start)} – {clock(s.end)}</b></span>
                    <span className="fld-aside tnum"><b>{secs(span)}</b>{s.speed !== 1 ? <> · {t('plays for {time}', { time: secs(span / s.speed) })}</> : null}</span></span>
                    <RangeSlider value={{ start: s.start, end: s.end }} limits={{ min: 0, max: info.duration, minSpan: Math.min(0.5, info.duration), maxSpan: Infinity }} labels={['0:00', clock(info.duration).replace(/\.\d$/, '')]} text={(v) => t('{time} into the video', { time: secs(v) })} onChange={(r) => change(r)} />
                  </div>
                </div>
              </Step>

              <Step title={t('Size and quality')}>
                <div className="adj roomy">
                  <div className="presets" role="group" aria-label={t('Size presets')}>
                    {PRESETS.map((p) => (
                      <button key={p.id} type="button" aria-pressed={preset?.id === p.id} onClick={() => change(p.patch)}>
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <div className="fld"><span className="fld-row"><span>{t('Width')} <b className="tnum">{t('{n} px', { n: s.width })}</b></span>
                    <span className="fld-aside tnum">{dims ? `${dims[0]} × ${dims[1]}` : ''}</span></span>
                    <Stops label={t('Width in pixels')} stops={widthStops} value={s.width} text={(v) => String(v)} onChange={(v) => change({ width: v })} />
                  </div>
                  <div className="fld"><span className="fld-row"><span>{t('Frame rate')} <b className="tnum">{t('{n} per second', { n: s.fps })}</b></span>
                    <span className="fld-aside tnum">{t('{n, plural, one {# frame} other {# frames}}', { n: frames })}</span></span>
                    <Stops label={t('Frames per second')} stops={fpsStops} value={s.fps} text={(v) => String(v)} onChange={(v) => change({ fps: v })} />
                  </div>
                  <GifLookFields colors={s.colors} detail={s.detail} dither={s.dither} onChange={change} />
                </div>
              </Step>

              <Step title={t('Playback')}>
                <div className="adj roomy">
                  <Row label={t('Speed')}>
                    <Segmented compact label={t('Speed')} options={SPEEDS.map((v) => ({ value: String(v), label: `${v}×` }))} value={String(s.speed)} onChange={(v) => change({ speed: +v })} />
                  </Row>
                  <Row label={t('Repeat')}>
                    <Segmented compact label={t('Repeat')} options={[{ value: 'loop', label: t('Forever') }, { value: 'once', label: t('Once') }]} value={s.loop ? 'loop' : 'once'} onChange={(v) => change({ loop: v === 'loop' })} />
                  </Row>
                </div>
              </Step>

              <Step title={t('Format')}>
                <MediaFormat value="gif" hasPicture gifOk onPick={(to) => { if (to !== 'gif') onFormat(to) }} />
              </Step>
            </>
          )}

        </Panel>
      </div>
    </main>
  )
}
