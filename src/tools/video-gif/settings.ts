// What the person can choose, and the limits that keep a GIF sensible. Pure.

import { editedSize, isEdited, type Edit } from '../image-convert/edit.ts'

export type Detail = 'full' | 'balanced' | 'small'
export interface GifSettings {
  /** seconds into the video */
  start: number
  end: number
  fps: number
  /** pixels across; the height follows the picture */
  width: number
  /** 16, 32, 64, 128 or 256 */
  colors: number
  dither: boolean
  /** how much tiny flicker between frames is ignored: more of it means a much smaller file */
  detail: Detail
  /** 1 = forever, 0 = play once */
  loop: boolean
  /** 0.5 slower .. 3 faster */
  speed: number
  /** turn, then cut a piece out of the picture (the same edit the photo tools use) */
  edit?: Edit
}

export const WIDTHS = [240, 320, 480, 640, 720]
export const MAX_WIDTH = 720
export const COLOR_STOPS = [16, 32, 64, 128, 256]
export const FPS_STOPS = [5, 8, 10, 12, 15, 20, 25]
export const SPEEDS = [0.5, 1, 1.5, 2, 3]

/** How far a colour may drift from what is on screen before we bother redrawing it (squared RGB distance). */
export const TOLERANCE: Record<Detail, number> = { full: 0, balanced: 120, small: 420 }

export function defaultSettings(duration: number, srcWidth: number): GifSettings {
  return {
    start: 0, end: Math.min(duration, 5), fps: 12, width: Math.min(480, srcWidth), colors: 256,
    dither: true, detail: 'balanced', loop: true, speed: 1,
  }
}

/** The settings, made safe: inside the video, no longer than the cap, no bigger than the picture. */
export function clampSettings(s: GifSettings, duration: number, srcWidth: number): GifSettings {
  const start = Math.min(Math.max(0, s.start), Math.max(0, duration - 0.1))
  const end = Math.min(duration, Math.max(start + 0.1, s.end))
  return {
    ...s, start, end,
    fps: Math.min(30, Math.max(1, Math.round(s.fps))),
    width: Math.min(MAX_WIDTH, srcWidth, Math.max(16, Math.round(s.width))),
    colors: COLOR_STOPS.includes(s.colors) ? s.colors : 256,
    speed: Math.min(4, Math.max(0.25, s.speed)),
  }
}

/** Source times (seconds) of every frame the GIF will show. */
export function frameTimes(s: GifSettings): number[] {
  const out: number[] = []
  const step = s.speed / s.fps
  for (let t = s.start; t < s.end - 1e-9; t += step) out.push(t)
  return out.length ? out : [s.start]
}

/** Output size for a source: the width asked for (never bigger than the source), height from the aspect ratio. */
export function outputSize(srcW: number, srcH: number, width: number): [number, number] {
  const w = Math.max(1, Math.min(Math.round(width), srcW))
  return [w, Math.max(1, Math.round((w * srcH) / srcW))]
}

/** How long the GIF plays, in seconds. */
export const gifSeconds = (s: GifSettings) => frameTimes(s).length / s.fps

/** The picture the GIF is made from, after any turn and crop: the size its width is measured against. */
export const sourceSize = (w: number, h: number, s: Pick<GifSettings, 'edit'>): [number, number] => (isEdited(s.edit) ? editedSize(w, h, s.edit) : [w, h])
