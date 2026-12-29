import { describe, expect, it } from 'vitest'
import { GifReader } from 'omggif'
import { GifWriter, lzw } from './gif.ts'
import { buildPalette, Histogram, Mapper } from './quantize.ts'

const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer())
const rng = (seed: number) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)

describe('lzw', () => {
  // decoding goes through omggif: write a 1-frame gif by hand and read it back
  const roundtrip = async (px: Uint8Array, colours: number) => {
    const pal = new Uint8Array(colours * 3)
    for (let i = 0; i < colours; i++) pal[i * 3] = i
    const width = 500, height = px.length / width
    const w = new GifWriter({ width, height, palette: pal, loops: 0 })
    w.add(px, 0)
    const r = new GifReader(await bytesOf(w.finish(10)))
    const rgba = new Uint8Array(px.length * 4); r.decodeAndBlitFrameRGBA(0, rgba)
    return Uint8Array.from({ length: px.length }, (_, i) => rgba[i * 4])
  }
  it('round-trips flat, random and long data (past the 4096-code reset)', async () => {
    for (const [n, colours, kind] of [[1000, 4, 'flat'], [50000, 16, 'random'], [200000, 255, 'random'], [100000, 7, 'ramp']] as const) {
      const r = rng(n)
      const px = new Uint8Array(n).map((_, i) => (kind === 'flat' ? 1 : kind === 'ramp' ? (i >> 3) % colours : Math.floor(r() * colours)))
      expect([...(await roundtrip(px, colours))]).toEqual([...px])
    }
  })
  it('gives compressible data a small stream', () => {
    expect(lzw(new Uint8Array(100000), 2).length).toBeLessThan(1000)
  })
})

describe('GifWriter', () => {
  const W = 8, H = 6
  const solid = (v: number) => new Uint8Array(W * H).fill(v)
  const palette = Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 0, 255])

  it('writes a valid, looping file', async () => {
    const w = new GifWriter({ width: W, height: H, palette, loops: 0 })
    w.add(solid(0), 0); w.add(solid(1), 10); w.add(solid(2), 20)
    const bytes = await bytesOf(w.finish(30))
    expect(String.fromCharCode(...bytes.subarray(0, 6))).toBe('GIF89a')
    const r = new GifReader(bytes)
    expect(r.width).toBe(W); expect(r.height).toBe(H); expect(r.numFrames()).toBe(3)
    expect(r.loopCount()).toBe(0)
    expect(r.frameInfo(0).delay).toBe(10)
  })
  it('plays once when asked: no loop block', async () => {
    const w = new GifWriter({ width: W, height: H, palette, loops: 1 })
    w.add(solid(0), 0)
    expect(new GifReader(await bytesOf(w.finish(10))).loopCount()).toBeNull()
  })
  it('keeps still frames as one longer frame', async () => {
    const w = new GifWriter({ width: W, height: H, palette, loops: 0 })
    w.add(solid(0), 0); w.add(solid(0), 10); w.add(solid(0), 20)
    const r = new GifReader(await bytesOf(w.finish(30)))
    expect(r.numFrames()).toBe(1)
    expect(r.frameInfo(0).delay).toBe(30)
  })
  it('stores only the rectangle that changed, and shows the right picture', async () => {
    const w = new GifWriter({ width: W, height: H, palette, loops: 0 })
    const a = solid(0), b = solid(0)
    b[2 * W + 3] = 2; b[3 * W + 4] = 2
    w.add(a, 0); w.add(b, 10)
    const r = new GifReader(await bytesOf(w.finish(20)))
    const f = r.frameInfo(1)
    expect([f.x, f.y, f.width, f.height]).toEqual([3, 2, 2, 2])
    expect(f.transparent_index).not.toBeNull()
    const px = new Uint8Array(W * H * 4)
    r.decodeAndBlitFrameRGBA(0, px); r.decodeAndBlitFrameRGBA(1, px)
    const at = (x: number, y: number) => [...px.subarray((y * W + x) * 4, (y * W + x) * 4 + 3)]
    expect(at(3, 2)).toEqual([0, 0, 255]); expect(at(0, 0)).toEqual([255, 0, 0]); expect(at(4, 2)).toEqual([255, 0, 0])
  })
  it('ignores changes smaller than the tolerance', async () => {
    const pal = Uint8Array.from([100, 100, 100, 101, 100, 100, 200, 0, 0])
    const w = new GifWriter({ width: W, height: H, palette: pal, loops: 0, tolerance: 4 })
    w.add(solid(0), 0); w.add(solid(1), 10) // one step of 1: ignored
    expect(new GifReader(await bytesOf(w.finish(20))).numFrames()).toBe(1)
  })
  it('never writes a delay under 2cs', async () => {
    const w = new GifWriter({ width: W, height: H, palette, loops: 0 })
    w.add(solid(0), 0); w.add(solid(1), 1)
    expect(new GifReader(await bytesOf(w.finish(2))).frameInfo(0).delay).toBeGreaterThanOrEqual(2)
  })
})

describe('palette', () => {
  const picture = (n: number, f: (i: number) => [number, number, number]) => { const d = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) { const [r, g, b] = f(i); d.set([r, g, b, 255], i * 4) } return d }
  it('finds the few colours a flat picture has', () => {
    const h = new Histogram(); h.add(picture(1000, (i) => (i % 2 ? [250, 10, 10] : [10, 10, 250])))
    const p = buildPalette(h, 16)
    expect(p.length / 3).toBe(2)
  })
  it('never exceeds the size asked for and covers a gradient closely', () => {
    const d = picture(256 * 20, (i) => { const v = i % 256; return [v, 255 - v, (v * 3) & 255] })
    const h = new Histogram(); h.add(d)
    const p = buildPalette(h, 32)
    expect(p.length / 3).toBeLessThanOrEqual(32)
    const m = new Mapper(p, false)
    const idx = new Uint8Array(d.length / 4); m.map(d, d.length / 4, 1, idx)
    let err = 0
    for (let i = 0; i < idx.length; i++) for (let c = 0; c < 3; c++) err += Math.abs(p[idx[i] * 3 + c] - d[i * 4 + c])
    expect(err / idx.length / 3).toBeLessThan(25)
  })
  it('dither only moves colours by a little, the same way on every frame', () => {
    const p = Uint8Array.from([0, 0, 0, 255, 255, 255])
    const m = new Mapper(p, true)
    const grey = picture(16, () => [128, 128, 128])
    const a = new Uint8Array(16), b = new Uint8Array(16)
    m.map(grey, 4, 4, a); m.map(grey, 4, 4, b)
    expect([...a]).toEqual([...b])
    expect(new Set(a).size).toBe(2) // mid grey becomes a mix of black and white
  })
})
