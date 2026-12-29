import { describe, expect, it } from 'vitest'
import { bestScale, fits, outSize, pieceToInput, placePiece, planTiles } from './upscale.ts'

describe('upscale sizes', () => {
  it('knows what fits', () => {
    expect(outSize(100, 50, 4)).toEqual([400, 200])
    expect(fits(1000, 1000, 4)).toBe(true)
    expect(fits(1100, 1100, 4)).toBe(false)
    expect(bestScale(1100, 1100)).toBe(2)
    expect(bestScale(2100, 2100)).toBe(0)
    expect(bestScale(500, 500)).toBe(4)
  })
})

describe('tiles', () => {
  it('cover every pixel exactly once', () => {
    for (const [w, h] of [[1, 1], [107, 33], [300, 300], [128, 128]] as const) {
      const seen = new Uint8Array(w * h)
      for (const t of planTiles(w, h)) {
        expect(t.sw).toBeLessThanOrEqual(128)
        expect(t.sx + t.ix + t.iw).toBeLessThanOrEqual(w)
        for (let y = 0; y < t.ih; y++) for (let x = 0; x < t.iw; x++) seen[(t.sy + t.iy + y) * w + t.sx + t.ix + x]++
      }
      expect(seen.every((v) => v === 1)).toBe(true)
    }
  })
  it('gives context on inner edges only', () => {
    const [first, second] = planTiles(300, 100)
    expect(first.ix).toBe(0)
    expect(second.ix).toBe(10)
  })
})

describe('placing a piece', () => {
  // a fake model that makes each pixel a 4x4 block of the same value
  const fake = (w: number, h: number, rgba: Uint8ClampedArray) => {
    const ow = w * 4, oh = h * 4, out = new Float32Array(3 * ow * oh), inp = pieceToInput(rgba, w, h)
    for (let c = 0; c < 3; c++) for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) out[c * ow * oh + y * ow + x] = inp[c * w * h + Math.floor(y / 4) * w + Math.floor(x / 4)]
    return { out, ow, oh }
  }
  it.each([[4, 1], [2, 2]] as const)('rebuilds the picture at %ix', (scale, shrink) => {
    const w = 300, h = 40
    const src = new Uint8ClampedArray(w * h * 4)
    for (let i = 0; i < w * h; i++) { src[i * 4] = i % 251; src[i * 4 + 1] = (i * 7) % 253; src[i * 4 + 2] = 9; src[i * 4 + 3] = 255 }
    const out = new Uint8ClampedArray(w * scale * h * scale * 4)
    for (const t of planTiles(w, h)) {
      const piece = new Uint8ClampedArray(t.sw * t.sh * 4)
      for (let y = 0; y < t.sh; y++) piece.set(src.subarray(((t.sy + y) * w + t.sx) * 4, ((t.sy + y) * w + t.sx + t.sw) * 4), y * t.sw * 4)
      const r = fake(t.sw, t.sh, piece)
      placePiece(out, w * scale, t, r.out, r.ow, r.oh, shrink)
    }
    for (const [x, y] of [[0, 0], [299, 39], [150, 20], [127, 5]]) {
      for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
        const o = ((y * scale + dy) * w * scale + x * scale + dx) * 4
        expect([out[o], out[o + 1], out[o + 2], out[o + 3]]).toEqual([...src.subarray((y * w + x) * 4, (y * w + x) * 4 + 3), 255])
      }
    }
  })
})
