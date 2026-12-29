// Pictures to one animated GIF: what the person can choose, and the maths that keeps it sensible. Pure.
import { COLOR_STOPS, MAX_WIDTH, outputSize, TOLERANCE, type Detail } from '../video-gif/settings.ts'

export { COLOR_STOPS, MAX_WIDTH, TOLERANCE, type Detail }

export type Fit = 'contain' | 'cover'
export interface PicGifSettings {
  /** pixels across; the height follows the first picture */
  width: number
  /** how long each picture stays, in seconds */
  seconds: number
  colors: number
  dither: boolean
  detail: Detail
  /** play forever (true) or once */
  loop: boolean
  /** 'contain' keeps the whole picture and fills the rest with `background`; 'cover' fills the frame and trims the edges */
  fit: Fit
  background: string
}

export const WIDTHS = [240, 320, 480, 640, 720]
export const SECONDS = [0.3, 0.5, 1, 2, 3, 5]

export const defaultSettings = (): PicGifSettings => ({ width: 480, seconds: 1, colors: 256, dither: true, detail: 'balanced', loop: true, fit: 'contain', background: '#ffffff' })

export function clampSettings(s: PicGifSettings, firstWidth: number): PicGifSettings {
  return {
    ...s,
    width: Math.min(MAX_WIDTH, Math.max(16, firstWidth), Math.max(16, Math.round(s.width))),
    seconds: Math.min(30, Math.max(0.1, s.seconds)),
    colors: COLOR_STOPS.includes(s.colors) ? s.colors : 256,
  }
}

/** The size of every frame: the first picture's shape at the width asked for (never bigger than that picture). */
export const frameSize = (firstW: number, firstH: number, width: number): [number, number] => outputSize(firstW, firstH, width)

/** Where a picture is drawn inside a w by h frame. */
export function placement(srcW: number, srcH: number, w: number, h: number, fit: Fit) {
  const k = fit === 'cover' ? Math.max(w / srcW, h / srcH) : Math.min(w / srcW, h / srcH)
  const dw = srcW * k, dh = srcH * k
  return { x: (w - dw) / 2, y: (h - dh) / 2, w: dw, h: dh }
}

/** How long the GIF plays, in seconds. */
export const totalSeconds = (pictures: number, s: Pick<PicGifSettings, 'seconds'>) => pictures * s.seconds

/** The GIF's first picture is its poster, so it fixes the frame. Say so when the others are a different shape. */
export const differentShape = (sizes: [number, number][]) => {
  const [a, b] = sizes[0] ?? [1, 1]
  return sizes.some(([w, h]) => Math.abs(w / h - a / b) > 0.02)
}
