import { describe, expect, it } from 'vitest'
import { clampSettings, defaultSettings, frameTimes, gifSeconds, outputSize, sourceSize } from './settings.ts'

describe('settings', () => {
  it('starts with the first 5 seconds at a sensible size', () => {
    const s = defaultSettings(60, 1920)
    expect([s.start, s.end, s.width]).toEqual([0, 5, 480])
    expect(defaultSettings(2, 320).width).toBe(320) // never bigger than the video
  })
  it('lists the frames to take', () => {
    const t = frameTimes({ ...defaultSettings(10, 640), start: 1, end: 2, fps: 10 })
    expect(t).toHaveLength(10)
    expect(t[0]).toBe(1); expect(t[9]).toBeCloseTo(1.9)
  })
  it('faster playback skips source time, slower repeats it', () => {
    const base = { ...defaultSettings(10, 640), start: 0, end: 4, fps: 10 }
    expect(frameTimes({ ...base, speed: 2 })).toHaveLength(20)
    expect(frameTimes({ ...base, speed: 0.5 })).toHaveLength(80)
    expect(gifSeconds({ ...base, speed: 2 })).toBe(2)
  })
  it('keeps the clip inside the video, with no cap on how long it is', () => {
    const c = clampSettings({ ...defaultSettings(100, 1920), start: 90, end: 400 }, 100, 1920)
    expect(c.end).toBeLessThanOrEqual(100); expect(c.start).toBeLessThan(c.end)
    const long = clampSettings({ ...defaultSettings(100, 1920), start: 0, end: 100 }, 100, 1920)
    expect(long.end - long.start).toBe(100)
    expect(frameTimes({ ...long, fps: 30 })).toHaveLength(3000)
  })
  it('clamps width and rejects odd colour counts', () => {
    expect(clampSettings({ ...defaultSettings(10, 4000), width: 4000 }, 10, 4000).width).toBe(720)
    expect(clampSettings({ ...defaultSettings(10, 400), width: 900 }, 10, 400).width).toBe(400)
    expect(clampSettings({ ...defaultSettings(10, 400), colors: 99 }, 10, 400).colors).toBe(256)
  })
  it('keeps the aspect ratio', () => { expect(outputSize(1920, 1080, 480)).toEqual([480, 270]); expect(outputSize(320, 240, 480)).toEqual([320, 240]) })
  it('measures width against the cropped picture', () => {
    const s = defaultSettings(10, 1920)
    expect(sourceSize(1920, 1080, s)).toEqual([1920, 1080])
    expect(sourceSize(1920, 1080, { edit: { rotate: 0, crop: { x: 0, y: 0, w: 0.5, h: 1 } } })).toEqual([960, 1080])
    expect(sourceSize(1920, 1080, { edit: { rotate: 90 } })).toEqual([1080, 1920])
  })
})
