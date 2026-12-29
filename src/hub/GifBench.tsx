import type React from 'react'
import { useCallback, useId, useEffect, useMemo, useRef, useState } from 'react'
import { download, formatBytes } from '../lib/files.ts'
import type { FileMeta } from '../lib/metadata.ts'
import { runGif, type GifRun } from '../tools/video-gif/runner.ts'
import { posterOf, probeVideo, type VideoInfo } from '../tools/video-gif/render.ts'
import {
  clampSettings, COLOR_STOPS, sourceSize, defaultSettings, FPS_STOPS, frameTimes, MAX_WIDTH, outputSize, SPEEDS, WIDTHS,
  type Detail, type GifSettings,
} from '../tools/video-gif/settings.ts'
import { RangeSlider, Segmented, SizeChange, Slider, type Mark } from '../ui/index.ts'
import { Stat, Stats, StageFrame } from '../ui/Stage.tsx'
import { DownloadBar } from './DownloadBar.tsx'
import { FileBar } from './FileBar.tsx'
import { Cropper } from './Cropper.tsx'
import { Panel, Step } from './Panel.tsx'
import type { StageItem } from './Stage.tsx'

export interface VideoSource { id: string; file: File; meta: FileMeta }
interface Out { url: string; blob: Blob; name: string; w: number; h: number; frames: number; seconds: number }
interface Entry { info?: VideoInfo; error?: string; s?: GifSettings; out?: Out; progress?: number; failed?: string; /** the settings `out` was made from */ madeFrom?: string }

const base = (name: string) => name.replace(/\.[^./\\]+$/, '') || 'video'
/** 83.4 -> "1:23.4" */
const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`
const secs = (t: number) => `${(Math.round(t * 10) / 10).toString()} s`

/** One-tap starting points: the three sizes people ask for. */
const PRESETS: { id: string; label: string; patch: Partial<GifSettings> }[] = [
  { id: 'small', label: 'Small', patch: { width: 320, fps: 10, colors: 64, detail: 'small' } },
  { id: 'medium', label: 'Medium', patch: { width: 480, fps: 12, colors: 256, detail: 'balanced' } },
  { id: 'large', label: 'Large', patch: { width: 640, fps: 15, colors: 256, detail: 'full' } },
]

/** A label on the left and a small joined control on the right, one line. */
function Row({ label, info, children }: { label: string; /** plain words for what this does; shows an "i" next to the label */ info?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className="fld-line plain">
      <span className="row-label">{label}
        {info && <button type="button" className="info-btn" aria-label={`What is ${label.toLowerCase()}?`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>i</button>}
      </span>
      {children}
      {info && open && <p id={id} className="info-text">{info}</p>}
    </div>
  )
}

/** A slider that moves between a short list of values, evenly spaced. */
function Stops({ label, stops, value, text, onChange }: { label: string; stops: number[]; value: number; text: (v: number) => string; onChange: (v: number) => void }) {
  const at = Math.max(0, stops.reduce((best, s, i) => (Math.abs(s - value) < Math.abs(stops[best] - value) ? i : best), 0))
  return (
    <Slider value={at} min={0} max={stops.length - 1} step={1} marks={stops.map((s, i): Mark => ({ v: i, label: text(s) }))} label={label} valueText={text(stops[at])} onChange={(i) => onChange(stops[i])} />
  )
}

export function GifBench({ sources, skipped, onAdd, onRemove, onBack }: {
  sources: VideoSource[]; skipped: number; onAdd: (files: File[]) => void; onRemove: (id: string) => void; onBack?: () => void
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
  const run = useRef<{ id: string; go: GifRun } | null>(null)
  const urls = useRef(new Set<string>())
  useEffect(() => () => { run.current?.go.cancel(); urls.current.forEach((u) => URL.revokeObjectURL(u)) }, [])
  const key = s ? JSON.stringify(s) : ''
  const lastTrim = useRef(false)
  useEffect(() => {
    if (!sel || !s || !e.info || e.madeFrom === key) return
    const id = sel.id, file = sel.file, settings = s, madeFrom = key
    const timer = window.setTimeout(() => {
      run.current?.go.cancel()
      const go = runGif(file, settings, (f, phase) => patch(id, { progress: phase === 'colours' ? f * 0.15 : 0.15 + f * 0.85 }))
      run.current = { id, go }
      patch(id, { progress: 0, failed: undefined })
      go.promise.then(
        (r) => {
          const url = URL.createObjectURL(r.blob); urls.current.add(url)
          setEntries((m) => {
            const old = m[id]?.out
            if (old) { URL.revokeObjectURL(old.url); urls.current.delete(old.url) }
            return { ...m, [id]: { ...m[id], progress: undefined, madeFrom, out: { url, blob: r.blob, name: `${base(file.name)}.gif`, w: r.width, h: r.height, frames: r.frames, seconds: r.seconds } } }
          })
          if (!lastTrim.current) setView('gif')
        },
        (err: Error & { code?: string }) => { if (err.code !== 'cancelled') patch(id, { progress: undefined, failed: err.message }) },
      )
    }, 500)
    return () => window.clearTimeout(timer)
  }, [sel?.id, key, e.info]) // eslint-disable-line react-hooks/exhaustive-deps

  const change = (p: Partial<GifSettings>, trim = false) => {
    if (!sel || !e.info || !s) return
    lastTrim.current = trim || 'edit' in p // while trimming or cropping, stay where you are
    if (trim) setView('edit')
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
  const busy = e.progress !== undefined
  const out = e.out
  const stale = !!out && e.madeFrom !== key
  const preset = s && PRESETS.find((p) => (Object.entries(p.patch) as [keyof GifSettings, unknown][]).every(([k, v]) => k === 'width' ? Math.min(v as number, info?.width ?? 9999) === s.width : s[k] === v))
  const gifOnScreen = view === 'gif' && !!out

  const items: StageItem[] = sources.map((v) => {
    const x = entries[v.id]
    return { id: v.id, name: v.file.name, size: v.file.size, meta: v.meta, preview: posters[v.id] ? ({ url: posters[v.id] } as StageItem['preview']) : undefined, status: x?.progress !== undefined ? 'working' : x?.out && x.madeFrom === JSON.stringify(x.s) ? 'done' : 'idle' }
  })

  /** The playing video, in whatever turn the crop screen gives it. It loops inside the chosen part. */
  const clip = (style: React.CSSProperties) => sel && (
    <video ref={video} src={src} style={style} muted autoPlay loop playsInline preload="auto" onTimeUpdate={loopClip} onLoadedMetadata={() => { if (video.current && s) video.current.currentTime = s.start }} aria-label={`Preview of ${sel.file.name}`} />
  )

  const stage = !sel ? null : (
    <StageFrame
      top={
        <FileBar
          items={items} selected={sel.id} title={gifOnScreen ? out.name : sel.file.name}
          onSelect={setSelId} onRemove={onRemove} onAdd={onAdd}
          stats={
        <Stats id={gifOnScreen ? 'gif' : 'video'}>
          {info && <Stat label="Dimensions"><b>{gifOnScreen ? `${out.w} × ${out.h}` : `${info.width} × ${info.height}`}</b></Stat>}
          {info && <Stat label="Length"><b>{gifOnScreen ? secs(out.seconds) : secs(info.duration)}</b></Stat>}
          <Stat label="File size"><SizeChange before={gifOnScreen ? out.blob.size : sel.file.size} /></Stat>
        </Stats>
          }
          aside={out ? (
            <div className="seg" role="group" aria-label="View">
              <button type="button" aria-pressed={view === 'edit'} onClick={() => setView('edit')}>Edit</button>
              <button type="button" aria-pressed={view === 'gif'} onClick={() => setView('gif')}>Result</button>
            </div>
          ) : undefined}
          extra={<>
            {skipped > 0 && <p className="stage-note">{skipped} {skipped === 1 ? 'file was' : 'files were'} left out: only videos go here.</p>}
            {onBack && <button type="button" className="link solo stage-note" onClick={onBack}>← Back</button>}
          </>}
        />
      }
    >
      {gifOnScreen || e.error || !info || !s ? (
        <div className="canvas">
          {e.error ? <div className="nopreview"><b>Oops</b><span>{e.error}</span></div>
            : gifOnScreen ? <img src={out.url} alt={`Preview of ${out.name}`} />
            : <>{clip({})}</>}
          {busy && <div className="canvas-busy" role="status"><span className="spin" aria-hidden="true" />Making your GIF… {Math.round((e.progress ?? 0) * 100)}%</div>}
          {!busy && stale && gifOnScreen && <div className="canvas-busy" role="status"><span className="spin" aria-hidden="true" />Updating…</div>}
        </div>
      ) : (
        <Cropper key={sel.id} media={clip} width={info.width} height={info.height} edit={s.edit} busy={busy} onChange={(ed) => change({ edit: ed })} />
      )}
      {e.failed && <p className="warn-note" role="alert">{e.failed}</p>}
    </StageFrame>
  )

  return (
    <main className="bench">
      <p className="sr-only" aria-live="polite">{busy ? 'Making your GIF' : out && !stale ? `GIF ready, ${formatBytes(out.blob.size)}` : ''}</p>
      <div className="bench-grid">
        <div className="stage-col">
          {stage}
          {sel && (
            <DownloadBar
              summary={busy ? <span className="dl-wait"><span className="spin" aria-hidden="true" />Making your GIF… {Math.round((e.progress ?? 0) * 100)}%</span>
                : stale ? <span className="dl-wait"><span className="spin" aria-hidden="true" />Updating…</span>
                : out ? <SizeChange before={sel.file.size} after={out.blob.size} />
                : e.error ? '' : <span className="dl-wait"><span className="spin" aria-hidden="true" />{info ? 'Making your GIF…' : 'Reading your video…'}</span>}
              label="Download GIF" disabled={!out || busy} onClick={() => out && download(out.blob, out.name)}
              note={out && out.blob.size > 15 * 1024 * 1024 ? <p className="warn-note">This GIF is large ({formatBytes(out.blob.size)}). Many sites and chat apps refuse files over 10 to 15 MB. Try Small, fewer colours, or a shorter clip.</p> : undefined}
            />
          )}
        </div>
        <Panel>
          {s && info && (
            <>
              <Step title="Which part">
                <div className="adj roomy">
                  <div className="fld"><span className="fld-row"><span>Clip <b className="tnum">{clock(s.start)} – {clock(s.end)}</b></span>
                    <span className="fld-aside tnum"><b>{secs(span)}</b>{s.speed !== 1 ? <> · plays for <b>{secs(span / s.speed)}</b></> : null}</span></span>
                    <RangeSlider value={{ start: s.start, end: s.end }} limits={{ min: 0, max: info.duration, minSpan: Math.min(0.5, info.duration), maxSpan: Infinity }} labels={['0:00', clock(info.duration).replace(/\.\d$/, '')]} text={(v) => `${secs(v)} into the video`} onChange={(r) => change(r, true)} />
                  </div>
                </div>
              </Step>

              <Step title="Size and quality">
                <div className="adj roomy">
                  <div className="presets" role="group" aria-label="Size presets">
                    {PRESETS.map((p) => (
                      <button key={p.id} type="button" aria-pressed={preset?.id === p.id} onClick={() => change(p.patch)}>
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <div className="fld"><span className="fld-row"><span>Width <b className="tnum">{s.width} px</b></span>
                    <span className="fld-aside tnum">{dims ? `${dims[0]} × ${dims[1]}` : ''}</span></span>
                    <Stops label="Width in pixels" stops={widthStops} value={s.width} text={(v) => String(v)} onChange={(v) => change({ width: v })} />
                  </div>
                  <div className="fld"><span className="fld-row"><span>Frame rate <b className="tnum">{s.fps} per second</b></span>
                    <span className="fld-aside tnum">{frames} frames</span></span>
                    <Stops label="Frames per second" stops={fpsStops} value={s.fps} text={(v) => String(v)} onChange={(v) => change({ fps: v })} />
                  </div>
                  <div className="fld"><span className="fld-row"><span>Colours <b className="tnum">{s.colors}</b></span></span>
                    <Stops label="Number of colours" stops={COLOR_STOPS} value={s.colors} text={(v) => String(v)} onChange={(v) => change({ colors: v })} />
                  </div>
                  <Row label="Reduce flicker" info="Video has tiny colour changes from one frame to the next that you can barely see, but they make the GIF bigger. Higher settings ignore more of them: a smaller file that is a little less exact.">
                    <Segmented compact label="Reduce flicker" options={[{ value: 'full' as Detail, label: 'Off' }, { value: 'balanced' as Detail, label: 'Low' }, { value: 'small' as Detail, label: 'High' }]} value={s.detail} onChange={(v) => change({ detail: v })} />
                  </Row>
                  <Row label="Dither" info="A GIF can only use 256 colours. Dither mixes tiny dots of nearby colours so skies, skin and other gradients look smooth instead of banded. Turn it off for cartoons and screenshots to save a little space.">
                    <Segmented compact label="Dither" options={[{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} value={s.dither ? 'on' : 'off'} onChange={(v) => change({ dither: v === 'on' })} />
                  </Row>
                </div>
              </Step>

              <Step title="Playback">
                <div className="adj roomy">
                  <Row label="Speed">
                    <Segmented compact label="Speed" options={SPEEDS.map((v) => ({ value: String(v), label: `${v}×` }))} value={String(s.speed)} onChange={(v) => change({ speed: +v })} />
                  </Row>
                  <Row label="Repeat">
                    <Segmented compact label="Repeat" options={[{ value: 'loop', label: 'Forever' }, { value: 'once', label: 'Once' }]} value={s.loop ? 'loop' : 'once'} onChange={(v) => change({ loop: v === 'loop' })} />
                  </Row>
                </div>
              </Step>
            </>
          )}

        </Panel>
      </div>
    </main>
  )
}
