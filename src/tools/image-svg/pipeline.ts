// Pixels in, SVG text out. Pure (the tracer itself is passed in), so the app, the tests and the benchmark run the same code.
import { greyOf, greyToRgba, hardenAlpha, otsu, paletteOf, snapToPalette, unevenLight, upscaleGrey } from './prepare.ts'
import { finishSvg, type TraceSettings } from './settings.ts'

/** @visioncortex/vtracer: raw RGBA in, SVG out. */
export type Vectorize = (rgba: Uint8Array, width: number, height: number, options: Record<string, unknown>) => string

/** Tuned on a benchmark of logos, icons, illustrations, scans and photos (see docs/tracing-benchmark.md): [simple, balanced, fine]. */
const SPECKLE = { logo: [14, 8, 3], art: [12, 6, 3], photo: [12, 5, 2] }
const LAYER = { logo: [32, 24, 12], art: [24, 16, 8], photo: [24, 16, 8] }
/** How the corners control reads: straight lines, or curves that let go of corners more or less readily. */
const corners = (c: 0 | 1 | 2) => (c === 0 ? { mode: 'polygon' } : { mode: 'spline', cornerThreshold: c === 1 ? 60 : 120, spliceThreshold: c === 1 ? 45 : 60 })

/** Options for the colour looks, once the pixels have been prepared. */
export function colourOptions(t: TraceSettings): Record<string, unknown> {
  const base = { ...corners(t.corners), pathPrecision: 2, optimize: 2, clustering: 'color-cluster', hierarchical: 'stacked', colorPrecision: 8 }
  // Logo and artwork were snapped to a few exact colours, so the tracer only has to find outlines and merge near-equal layers.
  const look = t.look === 'bw' ? 'photo' : t.look
  return { ...base, layerDifference: LAYER[look][t.detail], filterSpeckle: SPECKLE[look][t.detail] }
}

/** Options for black and white. `k` is how many times the picture was made bigger. */
export function bwOptions(t: TraceSettings, k: number, adaptive: boolean, threshold: number): Record<string, unknown> {
  return {
    ...corners(t.corners), pathPrecision: 2, optimize: 2, clustering: 'bw',
    filterSpeckle: [10, 4, 2][t.detail] * k, lengthThreshold: t.detail === 2 ? 4 : 8, ...(t.detail === 2 ? {} : { simplify: [2, 1][t.detail] }),
    ...(adaptive ? { adaptive: true, adaptiveT: 20 } : { binaryThreshold: threshold }),
  }
}

/** The colour most of the four corners share: that is the backdrop. Nothing if they are see-through. */
function cornerColour(px: Uint8Array | Uint8ClampedArray, w: number, h: number) {
  const at = (x: number, y: number) => { const i = (y * w + x) * 4; return { r: px[i], g: px[i + 1], b: px[i + 2], a: px[i + 3] } }
  const cs = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)]
  if (cs.some((c) => c.a < 128)) return undefined
  const near = (a: (typeof cs)[0], b: (typeof cs)[0]) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 48
  return cs.find((c) => cs.filter((d) => near(c, d)).length >= 3)
}

/** Upscale factor for black and white: thin lines keep their place, but the picture must stay a size the tracer handles quickly. */
export function bwScale(w: number, h: number, detail: 0 | 1 | 2): number {
  const want = detail === 2 ? 3 : 2, long = Math.max(w, h)
  for (let k = want; k > 1; k--) if (long * k <= 2600) return k
  return 1
}

/** `rgba` is changed in place. The SVG comes back sized w x h, whatever size it was traced at. */
export function traceRgba(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, t: TraceSettings, vectorize: Vectorize): string {
  hardenAlpha(rgba)
  if (t.look === 'bw') {
    const g = greyOf(rgba, w, h)
    const k = bwScale(w, h, t.detail)
    const adaptive = t.lighting === 'uneven' || (t.lighting === 'auto' && unevenLight(g, w, h))
    const threshold = t.threshold > 0 ? t.threshold : otsu(g)
    const big = upscaleGrey(g, w, h, k)
    const svg = vectorize(greyToRgba(big.g, adaptive ? null : threshold), big.w, big.h, bwOptions(t, k, adaptive, threshold))
    return finishSvg(svg, w, h, [big.w, big.h])
  }
  const snapped = t.look === 'photo' && t.colors >= 64 ? rgba : snapToPalette(rgba, w, h, paletteOf(rgba, w, h, t.colors))
  const svg = vectorize(snapped instanceof Uint8Array ? snapped : new Uint8Array(snapped.buffer, snapped.byteOffset, snapped.byteLength), w, h, colourOptions(t))
  return finishSvg(svg, w, h, [w, h], t.clear ? cornerColour(snapped, w, h) : undefined)
}
