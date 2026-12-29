import { describe, expect, it } from 'vitest'
import { audioBitrate, clampSettings, defaultSettings, estimateBytes, outputDims, outputName, videoBitrate, type MediaInfo } from './settings.ts'

const video: MediaInfo = { duration: 60, sourceBitrate: 8e6, video: { width: 1920, height: 1080, fps: 30, codec: 'avc' }, audio: { codec: 'aac', bitrate: 128e3, sampleRate: 48000, channels: 2 } }
const sound: MediaInfo = { duration: 120, audio: { codec: 'mp3', bitrate: 192e3, sampleRate: 44100, channels: 2 } }

describe('media settings', () => {
  it('starts with MP4 for a video and MP3 for a sound, over the whole file', () => {
    expect(defaultSettings(video)).toMatchObject({ target: 'mp4', start: 0, end: 60, height: 0, level: 'balanced', mute: false })
    expect(defaultSettings(sound).target).toBe('mp3')
    expect(defaultSettings(video, 'm4a').level).toBe('keep')
  })
  it('never offers a picture format for a file with no picture', () => {
    expect(clampSettings({ ...defaultSettings(sound), target: 'mp4' }, sound).target).toBe('mp3')
  })
  it('keeps the clip inside the file and the height below the picture', () => {
    const s = clampSettings({ ...defaultSettings(video), start: -3, end: 500, height: 2160 }, video)
    expect(s).toMatchObject({ start: 0, end: 60, height: 0 })
    expect(clampSettings({ ...defaultSettings(video), height: 720 }, video).height).toBe(720)
  })
  it('makes even picture sizes, because encoders insist', () => {
    expect(outputDims(video, { height: 720 })).toEqual([1280, 720])
    expect(outputDims({ ...video, video: { ...video.video!, width: 1000, height: 667 } }, { height: 481 })).toEqual([722, 482])
    expect(outputDims(video, { height: 0 })).toEqual([1920, 1080])
    expect(outputDims(sound, { height: 0 })).toBeUndefined()
  })
  it('asks for more bits for bigger, busier, better pictures, and fewer for WebM', () => {
    expect(videoBitrate(1920, 1080, 30, 'high', 'mp4')).toBeGreaterThan(videoBitrate(1920, 1080, 30, 'small', 'mp4'))
    expect(videoBitrate(1920, 1080, 30, 'balanced', 'webm')).toBeLessThan(videoBitrate(1920, 1080, 30, 'balanced', 'mp4'))
    expect(videoBitrate(16, 16, 1, 'small', 'mp4')).toBe(150e3)
    expect(audioBitrate('mp3', 'high')).toBe(256e3)
  })
  it('guesses the size of the result', () => {
    const half = estimateBytes(video, { ...defaultSettings(video), end: 30 })
    const all = estimateBytes(video, defaultSettings(video))
    expect(all / half).toBeCloseTo(2, 1)
    expect(estimateBytes(video, { ...defaultSettings(video), height: 360 })).toBeLessThan(all)
    expect(estimateBytes(video, { ...defaultSettings(video), mute: true })).toBeLessThan(all)
    expect(estimateBytes(sound, { ...defaultSettings(sound), level: 'balanced' })).toBe(Math.round((192e3 * 120) / 8))
    expect(estimateBytes(sound, { ...defaultSettings(sound), target: 'wav' })).toBe(44100 * 2 * 2 * 120)
  })
  it('measures the picture after a turn and a crop, and cannot copy what must be redrawn', () => {
    const edit = { rotate: 90 as const, crop: { x: 0, y: 0, w: 1, h: 0.5 } } // 1080 x 1920 after turning, then the top half
    expect(outputDims(video, { height: 0, edit })).toEqual([1080, 960])
    expect(outputDims(video, { height: 480, edit })).toEqual([540, 480])
    const odd = { rotate: 0 as const, crop: { x: 0, y: 0, w: 0.5, h: 1 } } // 960 x 1080
    expect(outputDims(video, { height: 0, edit: odd })).toEqual([960, 1080])
    expect(clampSettings({ ...defaultSettings(video), level: 'keep', edit }, video).level).toBe('balanced')
    expect(clampSettings({ ...defaultSettings(video), level: 'keep' }, video).level).toBe('keep')
    // a height must still be smaller than the cropped picture
    expect(clampSettings({ ...defaultSettings(video), height: 720, edit }, video).height).toBe(720)
    expect(clampSettings({ ...defaultSettings(video), height: 1000, edit }, video).height).toBe(0)
  })
  it('names the result after the file', () => {
    expect(outputName('IMG_1.MOV', 'mp4')).toBe('IMG_1.mp4')
    expect(outputName('talk', 'mp3')).toBe('talk.mp3')
  })
})
