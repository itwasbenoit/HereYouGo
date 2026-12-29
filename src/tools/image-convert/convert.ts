// The conversion pipeline: sniff -> decode to pixels -> (resize) -> encode. Runs inside a worker.
// Decode chain: native first (free, hardware-fast, Safari reads HEIC itself), WASM only when native fails.
import { FORMATS, sniff, type ImageFormat, type OutputFormat } from './formats.ts'

export interface ConvertOptions {
  to: OutputFormat
  /** 0..1, JPEG and WebP only */
  quality: number
  /** CSS color painted under transparent pixels; JPEG has no alpha */
  background: string
  /** longest edge in px, 0 = keep original size */
  maxEdge: number
}

export interface ConvertResult {
  blob: Blob
  from: ImageFormat | null
  decoder: 'native' | 'wasm'
  width: number
  height: number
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
      throw new ConvertError(from ? 'decode-failed' : 'unsupported', from ? `This ${FORMATS[from].label} file could not be read.` : 'This file is not a supported image.')
    }
    try {
      const { heicTo } = await import('heic-to/csp') // 3 MB of JS+WASM, loaded only when the browser cannot decode HEIC itself
      return { bitmap: await heicTo({ blob: file, type: 'bitmap' }), decoder: 'wasm' }
    } catch (wasmErr) {
      throw new ConvertError('decode-failed', `This HEIC file could not be read (${(wasmErr as Error)?.message ?? nativeErr}).`)
    }
  }
}

export async function convertImage(file: Blob, o: ConvertOptions): Promise<ConvertResult> {
  const head = new Uint8Array(await file.slice(0, 32).arrayBuffer())
  const from = sniff(head)
  const { bitmap, decoder } = await decode(file, from)

  let w = bitmap.width
  let h = bitmap.height
  if (o.maxEdge > 0 && Math.max(w, h) > o.maxEdge) {
    const k = o.maxEdge / Math.max(w, h)
    w = Math.max(1, Math.round(w * k))
    h = Math.max(1, Math.round(h * k))
  }

  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d')!
  if (o.to === 'jpeg') {
    ctx.fillStyle = o.background
    ctx.fillRect(0, 0, w, h)
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()

  const mime = FORMATS[o.to].mime
  const blob = await canvas.convertToBlob({ type: mime, quality: o.quality })
  // Safari silently returns a PNG when asked for WebP. Never hand that back labelled as WebP.
  if (blob.type !== mime) {
    throw new ConvertError('encode-unsupported', `This browser cannot create ${FORMATS[o.to].label} files. Pick JPG or PNG.`)
  }
  return { blob, from, decoder, width: w, height: h }
}
