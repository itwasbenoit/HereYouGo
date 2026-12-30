import { describe, expect, it } from 'vitest'
import { greyOf, hardenAlpha, otsu, paletteOf, snapToPalette, unevenLight, upscaleGrey } from './prepare.ts'
import { bwScale, traceRgba, type Vectorize } from './pipeline.ts'
import { DEFAULT_TRACE, withLook } from './settings.ts'

/** w x h picture from a function of (x, y) -> [r, g, b, a] */
function make(w: number, h: number, f: (x: number, y: number) => number[]) {
  const d = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(f(x, y), (y * w + x) * 4)
  return d
}
const fake = () => {
  const calls: { w: number; h: number; o: Record<string, unknown>; px: Uint8Array }[] = []
  const v: Vectorize = (px, w, h, o) => { calls.push({ w, h, o, px: new Uint8Array(px) }); return `<svg width="${w}" height="${h}"><path d="M0,0Z" fill="#ffffff"/></svg>` }
  return { calls, v }
}

describe('prepare', () => {
  it('makes see-through all or nothing', () => {
    const d = new Uint8ClampedArray([1, 2, 3, 40, 1, 2, 3, 200])
    hardenAlpha(d)
    expect([d[3], d[7]]).toEqual([0, 255])
  })
  it('finds the cut between dark and light', () => {
    const g = greyOf(make(10, 10, (x) => (x < 5 ? [30, 30, 30, 255] : [220, 220, 220, 255])), 10, 10)
    const t = otsu(g)
    expect(t).toBeGreaterThanOrEqual(30)
    expect(t).toBeLessThan(220)
  })
  it('notices uneven light and leaves even light alone', () => {
    const even = greyOf(make(60, 60, () => [230, 230, 230, 255]), 60, 60)
    const shade = greyOf(make(60, 60, (x) => { const v = 240 - x * 3; return [v, v, v, 255] }), 60, 60)
    expect(unevenLight(even, 60, 60)).toBe(false)
    expect(unevenLight(shade, 60, 60)).toBe(true)
  })
  it('the palette is the flat colours, not the blends between them', () => {
    // red | white, with a one-pixel pink seam between
    const d = make(40, 40, (x) => (x < 19 ? [220, 0, 0, 255] : x === 19 ? [240, 130, 130, 255] : x === 20 ? [250, 200, 200, 255] : [255, 255, 255, 255]))
    const pal = paletteOf(d, 40, 40, 2).map((c) => c.join(','))
    expect(pal.sort()).toEqual(['220,0,0', '255,255,255'])
  })
  it('snaps every pixel to its nearest palette colour and keeps see-through', () => {
    const d = make(2, 1, (x) => (x === 0 ? [250, 10, 10, 255] : [0, 0, 0, 0]))
    const out = snapToPalette(d, 2, 1, [[255, 0, 0], [0, 0, 255]])
    expect(Array.from(out)).toEqual([255, 0, 0, 255, 0, 0, 0, 0])
  })
  it('upscales grey with the right size', () => {
    const r = upscaleGrey(new Float32Array([0, 255, 0, 255]), 2, 2, 3)
    expect([r.w, r.h, r.g.length]).toEqual([6, 6, 36])
    expect(r.g[0]).toBe(0)
  })
})

describe('traceRgba', () => {
  it('half see-through edges do not reach the tracer (no black halo)', () => {
    const { calls, v } = fake()
    traceRgba(make(8, 8, (x) => [10, 20, 30, x < 4 ? 60 : 255]), 8, 8, withLook(DEFAULT_TRACE, 'art'), v)
    const alphas = new Set<number>()
    for (let i = 3; i < calls[0].px.length; i += 4) alphas.add(calls[0].px[i])
    expect([...alphas].sort()).toEqual([0, 255])
  })
  it('black and white: traces a bigger picture at a threshold, and sizes the SVG back', () => {
    const { calls, v } = fake()
    const svg = traceRgba(make(20, 10, (x) => (x < 10 ? [0, 0, 0, 255] : [255, 255, 255, 255])), 20, 10, withLook(DEFAULT_TRACE, 'bw'), v)
    expect([calls[0].w, calls[0].h]).toEqual([40, 20])
    expect(calls[0].o).toMatchObject({ clustering: 'bw' })
    expect(svg).toContain('<svg width="20" height="10" viewBox="0 0 40 20"')
  })
  it('uneven light switches on the tracer\'s adaptive threshold', () => {
    const { calls, v } = fake()
    traceRgba(make(60, 60, (x) => { const g = 240 - x * 3; return [g, g, g, 255] }), 60, 60, withLook(DEFAULT_TRACE, 'bw'), v)
    expect(calls[0].o).toMatchObject({ adaptive: true })
    const forced = fake()
    traceRgba(make(60, 60, (x) => { const g = 240 - x * 3; return [g, g, g, 255] }), 60, 60, { ...withLook(DEFAULT_TRACE, 'bw'), lighting: 'even', threshold: 90 }, forced.v)
    expect(forced.calls[0].o).toMatchObject({ binaryThreshold: 90 })
    expect(forced.calls[0].o.adaptive).toBeUndefined()
  })
  it('a logo is snapped to few colours before the tracer sees it', () => {
    const { calls, v } = fake()
    // two flat colours with JPEG-like noise
    const d = make(40, 40, (x, y) => { const n = ((x * 7 + y * 13) % 5) - 2; return x < 20 ? [200 + n, 20 + n, 20, 255] : [20, 30 + n, 200 + n, 255] })
    traceRgba(d, 40, 40, { ...withLook(DEFAULT_TRACE, 'logo'), colors: 2 }, v)
    const seen = new Set<string>()
    for (let i = 0; i < calls[0].px.length; i += 4) seen.add(calls[0].px.slice(i, i + 3).join(','))
    expect(seen.size).toBe(2)
  })
  it('clear drops the first shape when it is the backdrop', () => {
    const { v } = fake()
    const d = make(10, 10, () => [255, 255, 255, 255])
    expect(traceRgba(d.slice(), 10, 10, { ...withLook(DEFAULT_TRACE, 'logo'), colors: 2 }, v)).not.toContain('<path')
    expect(traceRgba(d.slice(), 10, 10, { ...withLook(DEFAULT_TRACE, 'logo'), colors: 2, clear: false }, v)).toContain('<path')
  })
  it('keeps the traced picture a manageable size', () => {
    expect(bwScale(800, 600, 1)).toBe(2)
    expect(bwScale(800, 600, 2)).toBe(3)
    expect(bwScale(1800, 1200, 2)).toBe(1)
  })
})
