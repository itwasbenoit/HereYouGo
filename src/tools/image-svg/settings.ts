// What the person chooses when turning a picture into an SVG, and what that means for the tracer. Pure data: no DOM.
import { t } from '../../i18n/index.ts'

export type Look = 'logo' | 'art' | 'photo' | 'bw'
export interface TraceSettings {
  look: Look
  /** colour looks: how many colours to keep, at most */
  colors: number
  /** 0 simple, 1 balanced, 2 fine: how small a shape still gets its own outline */
  detail: 0 | 1 | 2
  /** 0 sharp corners, 1 balanced, 2 rounded */
  corners: 0 | 1 | 2
  /** black and white: lighter than this becomes background (1..255). 0 = work it out from the picture */
  threshold: number
  /** black and white: one even light, uneven light (a phone photo of a page), or look and see */
  lighting: 'auto' | 'even' | 'uneven'
  /** leave out the background colour so the SVG is see-through */
  clear: boolean
}

export const LOOKS: { value: Look; label: string; hint: string }[] = [
  { value: 'logo', label: t('Logo'), hint: t('Flat colours') },
  { value: 'art', label: t('Artwork'), hint: t('Drawings, icons') },
  { value: 'photo', label: t('Photo'), hint: t('Many colours, big file') },
  { value: 'bw', label: t('Black & white'), hint: t('Line art, scans') },
]
export const COLOR_STOPS = [2, 4, 8, 16, 32, 64]
const LOOK_COLORS: Record<Look, number> = { logo: 8, art: 32, photo: 64, bw: 2 }

export const DEFAULT_TRACE: TraceSettings = { look: 'logo', colors: 8, detail: 1, corners: 1, threshold: 0, lighting: 'auto', clear: true }

/** Switching look moves the other controls to what suits it. */
export function withLook(t: TraceSettings, look: Look): TraceSettings {
  return { ...t, look, colors: LOOK_COLORS[look], clear: look === 'logo' || look === 'bw', detail: look === 'photo' ? 1 : t.detail, corners: look === 'logo' ? 1 : look === 'photo' ? 0 : t.corners }
}

/** Longest side the tracer works at. Bigger pictures are traced at this size and the SVG is scaled back up, which is free for vectors. */
export const TRACE_EDGE = 1800

/** The tracer sizes the SVG in its own pixels. Make it the size asked for, keep the shapes where they are, and (optionally) drop the backdrop. */
export function finishSvg(svg: string, w: number, h: number, traced: [number, number], clearBackdrop?: { r: number; g: number; b: number }): string {
  let out = svg.replace(/<svg\b[^>]*>/, (tag) => tag.replace(/\s(?:width|height)="[^"]*"/g, '').replace(/^<svg/, `<svg width="${w}" height="${h}" viewBox="0 0 ${traced[0]} ${traced[1]}"`))
  if (clearBackdrop) {
    const first = /<path\b[^>]*\/>\n?/.exec(out)
    const fill = first && /fill="#([0-9a-f]{6})"/i.exec(first[0])
    if (first && fill) {
      const n = parseInt(fill[1], 16), near = (a: number, b: number) => Math.abs(a - b) <= 24
      if (near(n >> 16, clearBackdrop.r) && near((n >> 8) & 255, clearBackdrop.g) && near(n & 255, clearBackdrop.b)) out = out.slice(0, first.index) + out.slice(first.index + first[0].length)
    }
  }
  return out
}
