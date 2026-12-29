// The two-pass GIF encoder, for any source of frames (video, pictures, PDF pages). Pure: pixels in, a GIF out.
// Pass 1 builds one palette for the whole animation from frames spread across it (a palette that changes per frame
// flickers). Pass 2 maps every frame, one at a time, and the writer keeps only what changed.
import { GifWriter } from './gif.ts'
import { buildPalette, Histogram, Mapper } from './quantize.ts'

export interface EncodeJob {
  width: number
  height: number
  /** how many frames there are */
  count: number
  /** RGBA pixels (width * height * 4) of the frames at these positions, in this order. `null` = that frame could not be read. */
  frames: (positions: number[]) => AsyncIterable<Uint8ClampedArray | null>
  /** when frame `i` appears, in hundredths of a second */
  startCs: (i: number) => number
  /** when the last frame stops showing */
  endCs: number
  colors: number
  dither: boolean
  /** play forever (true) or once */
  loop: boolean
  /** see GifOptions.tolerance */
  tolerance: number
  onProgress?: (done: number, of: number, phase: 'colours' | 'frames') => void
  /** called between frames; throw to stop */
  check?: () => void
}

export interface Encoded { blob: Blob; frames: number; /** frames that could not be read */ missing: number }

const SAMPLES = 24

export async function encodeGif(job: EncodeJob): Promise<Encoded> {
  const { width: w, height: h, count } = job
  const hist = new Histogram()
  const picks = count <= SAMPLES ? Array.from({ length: count }, (_, i) => i) : Array.from({ length: SAMPLES }, (_, i) => Math.floor((i * (count - 1)) / (SAMPLES - 1)))
  const step = Math.max(1, Math.floor((w * h) / 40000))
  let n = 0
  for await (const px of job.frames(picks)) {
    job.check?.()
    if (px) hist.add(px, step)
    job.onProgress?.(++n, picks.length, 'colours')
  }
  const palette = buildPalette(hist, job.colors - 1) // one slot of the table is kept for "unchanged"
  const mapper = new Mapper(palette, job.dither)
  const writer = new GifWriter({ width: w, height: h, palette, loops: job.loop ? 0 : 1, tolerance: job.tolerance })

  const idx = new Uint8Array(w * h)
  let i = 0, missing = 0
  for await (const px of job.frames(Array.from({ length: count }, (_, k) => k))) {
    job.check?.()
    if (px) { mapper.map(px, w, h, idx); writer.add(idx, job.startCs(i)) } else missing++
    i++
    job.onProgress?.(i, count, 'frames')
  }
  return { blob: writer.finish(job.endCs), frames: writer.frames, missing }
}
