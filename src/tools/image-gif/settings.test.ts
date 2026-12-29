import { describe, expect, it } from 'vitest'
import { clampSettings, defaultSettings, differentShape, frameSize, placement, totalSeconds } from './settings.ts'

describe('pictures to GIF settings', () => {
  it('sizes the frame from the first picture and never enlarges it', () => {
    expect(frameSize(4000, 3000, 480)).toEqual([480, 360])
    expect(frameSize(300, 200, 480)).toEqual([300, 200])
  })
  it('keeps the width inside the cap and the first picture', () => {
    expect(clampSettings({ ...defaultSettings(), width: 5000 }, 4000).width).toBe(720)
    expect(clampSettings({ ...defaultSettings(), width: 5000 }, 400).width).toBe(400)
    expect(clampSettings({ ...defaultSettings(), colors: 100 }, 800).colors).toBe(256)
  })
  it('contains a wide picture in a tall frame with bars, covers it by trimming', () => {
    const c = placement(200, 100, 100, 100, 'contain'), v = placement(200, 100, 100, 100, 'cover')
    expect(c).toEqual({ x: 0, y: 25, w: 100, h: 50 })
    expect(v).toEqual({ x: -50, y: 0, w: 200, h: 100 })
  })
  it('knows when pictures differ in shape and how long it plays', () => {
    expect(differentShape([[400, 300], [800, 600]])).toBe(false)
    expect(differentShape([[400, 300], [300, 400]])).toBe(true)
    expect(totalSeconds(4, { seconds: 2 })).toBe(8)
  })
})
