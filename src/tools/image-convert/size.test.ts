import { describe, expect, it } from 'vitest'
import { enlargeFactor, fitSize, isResized, ratioOf, scaleToTrack, trackToScale, TRACK_MAX } from './size.ts'

describe('fitSize', () => {
  it('keeps the size when nothing is asked', () => expect(fitSize(4032, 3024, {})).toEqual([4032, 3024]))
  it('scales both sides', () => expect(fitSize(4032, 3024, { scale: 0.5 })).toEqual([2016, 1512]))
  it('caps the longest side', () => expect(fitSize(4000, 2000, { maxEdge: 1000 })).toEqual([1000, 500]))
  it('never enlarges', () => expect(fitSize(800, 600, { maxEdge: 2000, scale: 1 })).toEqual([800, 600]))
  it('takes the stricter of the two', () => expect(fitSize(4000, 2000, { scale: 0.5, maxEdge: 1000 })).toEqual([1000, 500]))
  it('can show what a bigger size will be, but the converter itself never grows', () => {
    expect(fitSize(800, 600, { scale: 3 })).toEqual([800, 600])
    expect(fitSize(800, 600, { scale: 3 }, true)).toEqual([2400, 1800])
    expect(ratioOf(800, 600, { scale: 2, maxEdge: 1000 })).toBe(1.25)
  })
  it('picks how much AI must enlarge', () => {
    expect([0.5, 1, 1.01, 2, 2.01, 4].map((scale) => enlargeFactor(800, 600, { scale }))).toEqual([1, 1, 2, 2, 4, 4])
  })
  it('knows when it resizes', () => { expect(isResized({ scale: 1 })).toBe(false); expect(isResized({ scale: 0.5 })).toBe(true); expect(isResized({ maxEdge: 10 })).toBe(true); expect(isResized({ scale: 2 })).toBe(true) })
})

describe('the size track', () => {
  it('maps sizes to places and back', () => {
    for (const s of [0.1, 0.25, 0.5, 1, 1.5, 2, 3, 4]) expect(trackToScale(scaleToTrack(s))).toBeCloseTo(s, 6)
    expect(scaleToTrack(0.1)).toBe(0)
    expect(scaleToTrack(1)).toBe(1)
    expect(scaleToTrack(4)).toBeCloseTo(TRACK_MAX, 6)
  })
})
