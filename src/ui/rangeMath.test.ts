import { describe, expect, it } from 'vitest'
import { moveBoth, moveEnd } from './rangeMath.ts'

const L = { min: 0, max: 60, minSpan: 0.5, maxSpan: 15 }
describe('range ends', () => {
  it('moves the start but never past the end', () => {
    expect(moveEnd({ start: 5, end: 10 }, 'start', 7, L)).toEqual({ start: 7, end: 10 })
    expect(moveEnd({ start: 5, end: 10 }, 'start', 30, L).start).toBeCloseTo(9.5)
  })
  it('moves the end but never before the start', () => {
    expect(moveEnd({ start: 5, end: 10 }, 'end', 12, L)).toEqual({ start: 5, end: 12 })
    expect(moveEnd({ start: 5, end: 10 }, 'end', 1, L).end).toBeCloseTo(5.5)
  })
  it('stays inside the video', () => {
    expect(moveEnd({ start: 5, end: 10 }, 'end', 99, L)).toEqual({ start: 45, end: 60 }) // the start comes along
    expect(moveEnd({ start: 50, end: 55 }, 'end', 99, L).end).toBe(60)
    expect(moveEnd({ start: 5, end: 10 }, 'start', -3, L).start).toBe(0)
  })
  it('drags the other end along when stretched past the longest span', () => {
    const r = moveEnd({ start: 5, end: 10 }, 'end', 40, L)
    expect(r.end - r.start).toBeCloseTo(15); expect(r.end).toBe(40)
    const s = moveEnd({ start: 30, end: 40 }, 'start', 10, L)
    expect(s.end - s.start).toBeLessThanOrEqual(15 + 1e-9); expect(s.start).toBe(10)
  })
  it('snaps to the step', () => { expect(moveEnd({ start: 0, end: 5 }, 'end', 7.26, L).end).toBeCloseTo(7.3) })
  it('shifts both ends together and keeps the length', () => {
    expect(moveBoth({ start: 5, end: 10 }, 3, L)).toEqual({ start: 8, end: 13 })
    expect(moveBoth({ start: 5, end: 10 }, -9, L)).toEqual({ start: 0, end: 5 })
    expect(moveBoth({ start: 50, end: 58 }, 20, L)).toEqual({ start: 52, end: 60 })
  })
})
