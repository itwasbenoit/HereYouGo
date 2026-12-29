import { describe, expect, it } from 'vitest'
import { fitSize, isResized } from './size.ts'

describe('fitSize', () => {
  it('keeps the size when nothing is asked', () => expect(fitSize(4032, 3024, {})).toEqual([4032, 3024]))
  it('scales both sides', () => expect(fitSize(4032, 3024, { scale: 0.5 })).toEqual([2016, 1512]))
  it('caps the longest side', () => expect(fitSize(4000, 2000, { maxEdge: 1000 })).toEqual([1000, 500]))
  it('never enlarges', () => expect(fitSize(800, 600, { maxEdge: 2000, scale: 1 })).toEqual([800, 600]))
  it('takes the stricter of the two', () => expect(fitSize(4000, 2000, { scale: 0.5, maxEdge: 1000 })).toEqual([1000, 500]))
  it('knows when it resizes', () => { expect(isResized({ scale: 1 })).toBe(false); expect(isResized({ scale: 0.5 })).toBe(true); expect(isResized({ maxEdge: 10 })).toBe(true) })
})
