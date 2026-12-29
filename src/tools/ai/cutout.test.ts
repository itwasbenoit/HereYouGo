import { describe, expect, it } from 'vitest'
import { applyAlpha, fitEdge, tidy, toAlpha, toInput } from './cutout.ts'

describe('cutout maths', () => {
  it('shrinks big pictures, never grows small ones', () => {
    expect(fitEdge(8000, 6000)).toEqual([4096, 3072])
    expect(fitEdge(800, 600)).toEqual([800, 600])
    expect(fitEdge(1, 9000)).toEqual([1, 4096])
  })
  it('makes planar normalised input, see-through counts as white', () => {
    const px = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0]) // red, then fully see-through
    const t = toInput(px, 1) // side 1 reads the first pixel
    expect(t.length).toBe(3)
    expect(t[0]).toBeCloseTo((1 - 0.485) / 0.229, 4)
    expect(t[1]).toBeCloseTo((0 - 0.456) / 0.224, 4)
    const two = toInput(new Uint8ClampedArray(16).fill(0), 2)
    expect(two.length).toBe(12)
    expect(two[0]).toBeCloseTo((1 - 0.485) / 0.229, 4) // transparent black -> white
  })
  it('turns logits into 0..255', () => {
    const a = toAlpha([-20, 0, 20])
    expect([...a]).toEqual([0, 128, 255])
  })
  it('tidy keeps solid solid, empty empty, and stretches the edge', () => {
    expect([...tidy(new Uint8ClampedArray([0, 5, 128, 250, 255]))]).toEqual([0, 0, 128, 255, 255])
  })
  it('applyAlpha multiplies', () => {
    const px = new Uint8ClampedArray([1, 2, 3, 255, 1, 2, 3, 200])
    applyAlpha(px, [0, 128])
    expect(px[3]).toBe(0)
    expect(px[7]).toBe(100)
  })
})
