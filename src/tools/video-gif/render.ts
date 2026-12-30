// Video file -> GIF. Frames come from the browser's own decoder (WebCodecs, through Mediabunny), so colours match
// what the person sees in a player and no codec has to be downloaded. Runs in a worker; also fine on the main thread.
import { BlobSource, CanvasSink, Input, MATROSKA, MP4, QTFF, WEBM } from 'mediabunny'
import { encodeGif } from './encode.ts'
import { cropRect, isFullCrop, turnedSize } from '../image-convert/edit.ts'
import { clampSettings, frameTimes, outputSize, sourceSize, TOLERANCE, type GifSettings } from './settings.ts'
import { t } from '../../i18n/index.ts'

export class VideoError extends Error {
  code: 'no-video' | 'cannot-decode' | 'unreadable' | 'cancelled'
  constructor(code: VideoError['code'], message: string) { super(message); this.code = code }
}

export interface VideoInfo { duration: number; width: number; height: number; fps: number }

async function open(file: File) {
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] })
  let track
  try { track = await input.getPrimaryVideoTrack() } catch { throw new VideoError('unreadable', t("We couldn't read this video. The file may be damaged.")) }
  if (!track) throw new VideoError('no-video', t('There is no picture in this file.'))
  if (!(await track.canDecode())) throw new VideoError('cannot-decode', t("Your browser can't play this kind of video, so it can't make a GIF from it. Try Chrome, Edge or Safari, or a different file."))
  return { input, track }
}

/** Length and size of the picture, without decoding any of it. */
export async function probeVideo(file: File): Promise<VideoInfo> {
  const { input, track } = await open(file)
  try {
    const duration = await input.computeDuration()
    let fps = 30
    try { const s = await track.computePacketStats(60); if (s.averagePacketRate > 0) fps = Math.round(s.averagePacketRate) } catch { /* the average is a nicety */ }
    return { duration, width: track.displayWidth, height: track.displayHeight, fps }
  } finally { input.dispose() }
}

/** Turn and crop for the sink. The crop is in pixels of the picture as it looks after turning, like on the crop screen. */
function framing(track: { rotation: number; displayWidth: number; displayHeight: number }, s: GifSettings) {
  const e = s.edit
  if (!e) return {}
  const [tw, th] = turnedSize(track.displayWidth, track.displayHeight, e.rotate)
  const r = e.crop && !isFullCrop(e.crop) ? cropRect(tw, th, e.crop) : undefined
  return {
    ...(e.rotate ? { rotation: ((track.rotation + e.rotate) % 360) as 0 | 90 | 180 | 270 } : {}),
    ...(r ? { crop: { left: r.x, top: r.y, width: r.w, height: r.h } } : {}),
  }
}

/** A small still from the start of the video, for its file card. */
export async function posterOf(file: File): Promise<Blob | null> {
  const { input, track } = await open(file)
  try {
    const w = 120, h = Math.max(1, Math.round((w * track.displayHeight) / track.displayWidth))
    const f = await new CanvasSink(track, { width: w, height: h, fit: 'fill' }).getCanvas(0)
    if (!f) return null
    const c = document.createElement('canvas'); c.width = w; c.height = h
    c.getContext('2d')!.drawImage(f.canvas as CanvasImageSource, 0, 0)
    return await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.8))
  } catch { return null } finally { input.dispose() }
}

export interface RenderResult { blob: Blob; width: number; height: number; frames: number; seconds: number }
export type Progress = (done: number, of: number, phase: 'colours' | 'frames') => void

const aborted = (signal?: AbortSignal) => { if (signal?.aborted) throw new VideoError('cancelled', 'Stopped.') }

export async function renderGif(file: File, wanted: GifSettings, onProgress?: Progress, signal?: AbortSignal): Promise<RenderResult> {
  const { input, track } = await open(file)
  try {
    const duration = await input.computeDuration()
    const s = clampSettings(wanted, duration, track.displayWidth)
    const [w, h] = outputSize(...sourceSize(track.displayWidth, track.displayHeight, s), s.width)
    const times = frameTimes(s)
    const sink = new CanvasSink(track, { width: w, height: h, fit: 'fill', ...framing(track, s) })
    const pixels = (c: OffscreenCanvas | HTMLCanvasElement) => (c.getContext('2d') as OffscreenCanvasRenderingContext2D).getImageData(0, 0, w, h).data
    let any = false
    const { blob, frames } = await encodeGif({
      width: w, height: h, count: times.length, colors: s.colors, dither: s.dither, loop: s.loop, tolerance: TOLERANCE[s.detail],
      startCs: (i) => Math.round((i * 100) / s.fps), endCs: Math.round((times.length * 100) / s.fps),
      frames: async function* (at) { for await (const f of sink.canvasesAtTimestamps(at.map((i) => times[i]))) { if (f) any = true; yield f ? pixels(f.canvas) : null } },
      onProgress, check: () => aborted(signal),
    })
    if (!any) throw new VideoError('unreadable', t('No picture could be read from this part of the video.'))
    return { blob, width: w, height: h, frames, seconds: times.length / s.fps }
  } finally { input.dispose() }
}
