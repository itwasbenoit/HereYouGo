// The conversion pipeline: sniff -> decode to pixels -> (resize) -> encode. Runs inside a worker.
// Decode chain: native first (free, hardware-fast, Safari reads HEIC itself), WASM only when native fails.
import { cropRect, isFullCrop, turnedSize, type Crop, type Turn } from './edit.ts'
import { fitSize } from './size.ts'
import { keepDetails } from './exif.ts'
import type { OptimizeSettings } from '../image-svg/optimize.ts'
import type { TraceSettings } from '../image-svg/settings.ts'
import { FORMATS, sniff, type ImageFormat, type OutputFormat } from './formats.ts'
import { t } from '../../i18n/index.ts'

export interface ConvertOptions {
  to: OutputFormat
  /** 0..1, JPEG and WebP only */
  quality: number
  /** CSS color painted under transparent pixels; JPEG has no alpha */
  background: string
  /** longest edge in px, 0 = keep original size */
  maxEdge: number
  /** 0..1 share of the original size, 1 or missing = keep */
  scale?: number
  /** PNG only: reduce to this many colours (2..256). 0 = keep every colour */
  colors?: number
  /** quarter turns clockwise, applied first */
  rotate?: Turn
  /** a piece to keep, as fractions of the turned picture */
  crop?: Crop
  /** copy the original's date, camera and location into the new file (JPG and PNG). Off: they are left out. */
  keepMeta?: boolean
  /** SVG only: how to trace the picture */
  trace?: TraceSettings
  /** SVG to SVG: how far to squeeze it. Used by the hub, not the worker (that is a different job: it never draws the picture). */
  optimize?: OptimizeSettings
}

export interface ConvertResult {
  blob: Blob
  from: ImageFormat | null
  decoder: 'native' | 'wasm'
  width: number
  height: number
  /** the picture's own size, before any resizing */
  srcWidth: number
  srcHeight: number
}

export class ConvertError extends Error {
  code: 'unsupported' | 'encode-unsupported' | 'decode-failed'
  constructor(code: ConvertError['code'], message: string) {
    super(message)
    this.code = code
  }
}

async function decode(file: Blob, from: ImageFormat | null): Promise<{ bitmap: ImageBitmap; decoder: 'native' | 'wasm' }> {
  try {
    // 'from-image' applies EXIF orientation, so phone photos are not rotated wrongly.
    return { bitmap: await createImageBitmap(file, { imageOrientation: 'from-image' }), decoder: 'native' }
  } catch (nativeErr) {
    if (from !== 'heic') {
      throw new ConvertError(from ? 'decode-failed' : 'unsupported', from ? t('This {format} file could not be read.', { format: FORMATS[from].label }) : t('This file is not a supported image.'))
    }
    try {
      const { heicTo } = await import('heic-to/csp') // 3 MB of JS+WASM, loaded only when the browser cannot decode HEIC itself
      return { bitmap: await heicTo({ blob: file, type: 'bitmap' }), decoder: 'wasm' }
    } catch (wasmErr) {
      throw new ConvertError('decode-failed', t('This HEIC file could not be read ({reason}).', { reason: String((wasmErr as Error)?.message ?? nativeErr) }))
    }
  }
}

export async function convertImage(file: Blob, o: ConvertOptions): Promise<ConvertResult> {
  const head = new Uint8Array(await file.slice(0, 32).arrayBuffer())
  const from = sniff(head)
  const { bitmap, decoder } = await decode(file, from)

  const srcWidth = bitmap.width
  const srcHeight = bitmap.height
  // 1. turn, 2. cut out the piece, 3. shrink what is left
  const turn = o.rotate ?? 0
  let source: ImageBitmap | OffscreenCanvas = bitmap
  let [tw, th] = [srcWidth, srcHeight]
  if (turn) {
    ;[tw, th] = turnedSize(srcWidth, srcHeight, turn)
    const t = new OffscreenCanvas(tw, th)
    const tctx = t.getContext('2d')!
    tctx.translate(tw / 2, th / 2); tctx.rotate((turn * Math.PI) / 180); tctx.drawImage(bitmap, -srcWidth / 2, -srcHeight / 2)
    source = t
  }
  const piece = o.crop && !isFullCrop(o.crop) ? cropRect(tw, th, o.crop) : { x: 0, y: 0, w: tw, h: th }
  const [w, h] = fitSize(piece.w, piece.h, o)

  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d')!
  // JPG has no see-through; black and white tracing needs a page to be black on
  if (o.to === 'jpeg' || (o.to === 'svg' && o.trace?.look === 'bw')) {
    ctx.fillStyle = o.background
    ctx.fillRect(0, 0, w, h)
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, piece.x, piece.y, piece.w, piece.h, 0, 0, w, h)
  bitmap.close()

  if (o.to === 'svg') {
    const { traceCanvas } = await import('../image-svg/trace.ts') // the tracer is a 700 KB WebAssembly file, fetched on first use
    const { DEFAULT_TRACE } = await import('../image-svg/settings.ts')
    return { blob: await traceCanvas(canvas, o.trace ?? DEFAULT_TRACE), from, decoder, width: w, height: h, srcWidth, srcHeight }
  }
  const to = o.to // not SVG from here on
  const mime = FORMATS[to].mime
  const details = (b: Blob) => (o.keepMeta ? keepDetails(b, file, to, w, h) : Promise.resolve(b))
  if (o.to === 'png' && o.colors && o.colors > 0) {
    const { default: UPNG } = await import('upng-js') // small pure-JS encoder, loaded only when colours are reduced
    const px = ctx.getImageData(0, 0, w, h)
    const png = UPNG.encode([px.data.buffer as ArrayBuffer], w, h, Math.max(2, Math.min(256, o.colors)))
    return { blob: await details(new Blob([png], { type: mime })), from, decoder, width: w, height: h, srcWidth, srcHeight }
  }
  const blob = await canvas.convertToBlob({ type: mime, quality: o.quality })
  // Safari silently returns a PNG when asked for WebP. Never hand that back labelled as WebP.
  if (blob.type !== mime) {
    throw new ConvertError('encode-unsupported', t('This browser cannot create {format} files. Pick JPG or PNG.', { format: FORMATS[to].label }))
  }
  return { blob: await details(blob), from, decoder, width: w, height: h, srcWidth, srcHeight }
}
