// Everything we can tell the person about a file before converting it. Reads only; changes nothing.
import { localeTag } from '../i18n/index.ts'
import { inspectImage, type ImageFacts } from './inspect.ts'
import { detectKind, detectText, type Kind } from './kinds.ts'

export interface FileMeta extends ImageFacts {
  kind: Kind
  make?: string
  model?: string
  /** as printed by the camera, local time: "12 Jun 2026, 18:42" */
  taken?: string
  gps?: { lat: number; lon: number }
  colorProfile?: string
  width?: number
  height?: number
  rotated?: boolean
  /** SVG only: the artwork drawn as a PNG. The app works on this from then on. */
  raster?: File
}

/** EXIF "2026:06:12 18:42:11" -> "12 Jun 2026, 18:42". No timezone maths: show what the camera wrote. */
export function formatTaken(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const m = raw.match(/^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})/)
  if (!m) return undefined
  if (+m[2] < 1 || +m[2] > 12) return undefined
  const tag = localeTag() === 'en' ? 'en-GB' : localeTag()
  const date = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])))
  return `${date}, ${m[4]}:${m[5]}`
}

export async function readMeta(file: File): Promise<FileMeta> {
  const head = new Uint8Array(await file.slice(0, 16384).arrayBuffer())
  let kind = detectKind(head)
  // An ISO disc image says so 32 KB in.
  if (kind.family === 'unknown' && file.size > 0x8006 && new TextDecoder().decode(await file.slice(0x8001, 0x8006).arrayBuffer()) === 'CD001') kind = { family: 'archive', format: 'iso' }
  if (kind.family === 'unknown') kind = detectText(file.name, head) ?? kind
  const meta: FileMeta = { kind }
  if (kind.family === 'image' && kind.format === 'svg') {
    try {
      const { rasterizeSvg } = await import('../tools/image-convert/svg.ts')
      const r = await rasterizeSvg(file)
      return { kind, alpha: true, width: r.width, height: r.height, raster: new File([r.png], file.name, { type: 'image/png', lastModified: file.lastModified }) }
    } catch { return { kind: { family: 'unknown', format: 'unknown' } } }
  }
  if (kind.family !== 'image') return meta

  Object.assign(meta, inspectImage(kind.format, new Uint8Array(await file.slice(0, kind.format === 'gif' ? 4_000_000 : 8192).arrayBuffer())))

  if (kind.format === 'jpeg' || kind.format === 'heic' || kind.format === 'png' || kind.format === 'webp' || kind.format === 'avif') {
    try {
      const { default: exifr } = await import('exifr/dist/full.esm.mjs')
      const r = await exifr.parse(file, { gps: true, icc: true, exif: true, tiff: true, reviveValues: false })
      if (r) {
        meta.make = typeof r.Make === 'string' ? r.Make.trim() : undefined
        meta.model = typeof r.Model === 'string' ? r.Model.trim() : undefined
        meta.taken = formatTaken(r['36867'] ?? r.DateTimeOriginal ?? r.CreateDate)
        if (typeof r.latitude === 'number' && typeof r.longitude === 'number') meta.gps = { lat: r.latitude, lon: r.longitude }
        meta.colorProfile = typeof r.ProfileDescription === 'string' ? r.ProfileDescription : undefined
        const w = r.ExifImageWidth ?? r.PixelXDimension ?? r.ImageWidth
        const h = r.ExifImageHeight ?? r.PixelYDimension ?? r.ImageHeight
        if (typeof w === 'number' && typeof h === 'number') { meta.width = w; meta.height = h }
        meta.rotated = typeof r.Orientation === 'string' ? !/Horizontal/.test(r.Orientation) : typeof r.Orientation === 'number' ? r.Orientation > 1 : false
      }
    } catch { /* unreadable metadata is not an error: the picture can still be converted */ }
  }
  return meta
}

/** "47.61° N, 122.33° W" */
export const formatGps = (g: { lat: number; lon: number }) =>
  `${Math.abs(g.lat).toFixed(2)}° ${g.lat >= 0 ? 'N' : 'S'}, ${Math.abs(g.lon).toFixed(2)}° ${g.lon >= 0 ? 'E' : 'W'}`
