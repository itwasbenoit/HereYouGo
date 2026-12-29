import { describe, expect, it } from 'vitest'
import { fitRatio, moveBox, resizeBox, scaleBox } from './cropMath.ts'

const W = 1000, H = 800
const box = { x: 200, y: 200, w: 400, h: 300 }

describe('cropMath', () => {
  it('moves but stays inside', () => {
    expect(moveBox(box, 50, -50, W, H)).toEqual({ ...box, x: 250, y: 150 })
    expect(moveBox(box, 9999, 9999, W, H)).toEqual({ ...box, x: 600, y: 500 })
    expect(moveBox(box, -9999, -9999, W, H)).toEqual({ ...box, x: 0, y: 0 })
  })
  it('drags an edge and keeps the opposite one', () => {
    const r = resizeBox(box, 'e', 800, 0, W, H, null)
    expect(r).toEqual({ x: 200, y: 200, w: 600, h: 300 })
    const l = resizeBox(box, 'w', 100, 0, W, H, null)
    expect(l.x + l.w).toBe(600); expect(l.x).toBe(100)
  })
  it('drags a corner freely', () => expect(resizeBox(box, 'se', 700, 600, W, H, null)).toEqual({ x: 200, y: 200, w: 500, h: 400 }))
  it('never leaves the picture or goes below the minimum', () => {
    const r = resizeBox(box, 'se', 5000, 5000, W, H, null)
    expect(r.x + r.w).toBe(W); expect(r.y + r.h).toBe(H)
    expect(resizeBox(box, 'se', 0, 0, W, H, null, 16)).toMatchObject({ w: 16, h: 16 })
  })
  it('keeps the ratio when dragging a corner', () => {
    const r = resizeBox(box, 'se', 800, 700, W, H, 1)
    expect(r.w).toBeCloseTo(r.h); expect(r.x).toBe(200); expect(r.y).toBe(200)
  })
  it('keeps the ratio when dragging an edge, centred on the other axis', () => {
    const r = resizeBox({ x: 100, y: 100, w: 200, h: 200 }, 'e', 500, 0, W, H, 2)
    expect(r.w / r.h).toBeCloseTo(2); expect(r.x).toBe(100)
    expect(r.y + r.h / 2).toBeCloseTo(200)
  })
  it('fits a ratio inside a box', () => {
    expect(fitRatio({ x: 0, y: 0, w: 1000, h: 800 }, 1)).toEqual({ x: 100, y: 0, w: 800, h: 800 })
    expect(fitRatio({ x: 0, y: 0, w: 1000, h: 800 }, 2)).toEqual({ x: 0, y: 150, w: 1000, h: 500 })
  })
  it('scales around the centre within bounds', () => {
    const r = scaleBox(box, 0.5, W, H)
    expect(r).toEqual({ x: 300, y: 275, w: 200, h: 150 })
    expect(scaleBox(box, 100, W, H).w).toBeLessThanOrEqual(W)
  })
})
