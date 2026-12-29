import { describe, expect, it } from 'vitest'
import { addTurn, cropRect, editedSize, isEdited, turnCrop } from './edit.ts'

describe('edit', () => {
  it('turns by quarter turns and wraps', () => { expect(addTurn(270, 90)).toBe(0); expect(addTurn(0, -90)).toBe(270) })
  it('measures a turned picture', () => expect(editedSize(4000, 3000, { rotate: 90 })).toEqual([3000, 4000]))
  it('measures a cropped picture', () => expect(editedSize(4000, 3000, { rotate: 0, crop: { x: 0.25, y: 0, w: 0.5, h: 1 } })).toEqual([2000, 3000]))
  it('crops after turning', () => expect(editedSize(4000, 3000, { rotate: 90, crop: { x: 0, y: 0, w: 1, h: 0.5 } })).toEqual([3000, 2000]))
  it('keeps the crop inside the picture', () => expect(cropRect(100, 100, { x: 0.9, y: 0.9, w: 0.5, h: 0.5 })).toEqual({ x: 90, y: 90, w: 10, h: 10 }))
  it('never makes an empty crop', () => expect(cropRect(100, 100, { x: 1, y: 1, w: 0, h: 0 })).toEqual({ x: 99, y: 99, w: 1, h: 1 }))
  it('knows when nothing changed', () => { expect(isEdited({ rotate: 0 })).toBe(false); expect(isEdited({ rotate: 0, crop: { x: 0, y: 0, w: 1, h: 1 } })).toBe(false); expect(isEdited({ rotate: 180 })).toBe(true) })
  it('moves a crop with the picture, and four turns come back', () => {
    const c = { x: 0, y: 0, w: 0.5, h: 0.25 }
    expect(turnCrop(c, 90)).toEqual({ x: 0.75, y: 0, w: 0.25, h: 0.5 })
    let r = c; for (let i = 0; i < 4; i++) r = turnCrop(r, 90)
    expect(r).toEqual(c)
    expect(turnCrop(turnCrop(c, 90), -90)).toEqual(c)
  })
})
