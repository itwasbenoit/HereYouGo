// SVG is not pixels, so it cannot go straight through the converter. Before anything else it is drawn once, at a
// good size, into a PNG. Everything after that (crop, resize, JPG/WebP, PDF) works on that picture like any other.
// Pure helpers first (tested without a DOM), then the one function that needs the browser.
import { svgStart } from './formats.ts'
import { t } from '../../i18n/index.ts'

const UNIT: Record<string, number> = { '': 1, px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 }

/** "120", "12.5px", "2in" -> pixels. Percentages and font units depend on the page, so they are unknown (null). */
export function lengthPx(v: string | undefined): number | null {
  const m = v?.trim().match(/^([+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(px|pt|pc|mm|cm|in)?$/i)
  if (!m) return null
  const n = parseFloat(m[1]) * UNIT[(m[2] ?? '').toLowerCase()]
  return n > 0 && isFinite(n) ? n : null
}

function rootTag(text: string): { start: number; end: number; tag: string } | null {
  const start = svgStart(text)
  const m = /^<svg\b[^>]*>/i.exec(text.slice(start))
  return m ? { start, end: start + m[0].length, tag: m[0] } : null
}
const attr = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)?.slice(1).find((x) => x !== undefined)

/** The size the artwork says it has: width and height, else its viewBox, else nothing. */
export function naturalSize(text: string): { w: number; h: number; viewBox?: string } | null {
  const root = rootTag(text)
  if (!root) return null
  const vb = attr(root.tag, 'viewBox')?.trim().split(/[\s,]+/).map(Number)
  const box = vb && vb.length === 4 && vb.every(isFinite) && vb[2] > 0 && vb[3] > 0 ? vb : null
  const w = lengthPx(attr(root.tag, 'width')), h = lengthPx(attr(root.tag, 'height'))
  const viewBox = box ? box.join(' ') : undefined
  if (w && h) return { w, h, viewBox }
  if (box) {
    const ratio = box[2] / box[3]
    if (w) return { w, h: w / ratio, viewBox }
    if (h) return { w: h * ratio, h, viewBox }
    return { w: box[2], h: box[3], viewBox }
  }
  return null
}

export const MIN_EDGE = 1024
export const MAX_EDGE = 4096
/** Artwork has no pixels of its own, so a 24 px icon would come out tiny. Draw it so the long side is 1024 to 4096 px. */
export function workingSize(w: number, h: number): [number, number] {
  const long = Math.max(w, h)
  const k = long < MIN_EDGE ? MIN_EDGE / long : long > MAX_EDGE ? MAX_EDGE / long : 1
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]
}

/** Give the root <svg> an exact pixel size (browsers draw size-less SVGs at 0x0 or 300x150) and a viewBox so the art scales with it. */
export function withSize(text: string, w: number, h: number, viewBox?: string): string {
  const root = rootTag(text)
  if (!root) return text
  let tag = root.tag.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
  const add = ` width="${w}" height="${h}"${/\sviewBox\s*=/i.test(tag) || !viewBox ? '' : ` viewBox="${viewBox}"`}`
  tag = tag.replace(/^<svg/i, (s) => s + add)
  return text.slice(0, root.start) + tag + text.slice(root.end)
}

export class SvgError extends Error {}

export interface Rasterized { png: Blob; width: number; height: number }

/** Draw an SVG file to a transparent PNG. Browser only: the picture is loaded through <img>, which runs no scripts and fetches nothing. */
export async function rasterizeSvg(file: Blob): Promise<Rasterized> {
  if (file.size > 30_000_000) throw new SvgError(t('This SVG is too big to open.'))
  const text = await file.text()
  const nat = naturalSize(text) ?? { w: 512, h: 512 }
  const [w, h] = workingSize(nat.w, nat.h)
  const url = URL.createObjectURL(new Blob([withSize(text, w, h, ('viewBox' in nat && nat.viewBox) || `0 0 ${nat.w} ${nat.h}`)], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    try { await img.decode() } catch { throw new SvgError(t('This SVG could not be read.')) }
    const canvas = new OffscreenCanvas(w, h)
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h)
    return { png: await canvas.convertToBlob({ type: 'image/png' }), width: w, height: h }
  } finally { URL.revokeObjectURL(url) }
}
