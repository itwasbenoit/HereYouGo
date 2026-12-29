import { describe, expect, it } from 'vitest'
import { GifReader } from 'omggif'
import { encodeGif } from './encode.ts'

const solid = (w: number, h: number, r: number, g: number, b: number) => {
  const d = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) d.set([r, g, b, 255], i * 4)
  return d
}
const COLOURS = [[220, 30, 30], [30, 200, 40], [30, 40, 220]]

describe('encodeGif', () => {
  const job = (over: Partial<Parameters<typeof encodeGif>[0]> = {}) => ({
    width: 8, height: 6, count: 3, colors: 16, dither: false, loop: true, tolerance: 0,
    startCs: (i: number) => i * 50, endCs: 150,
    frames: async function* (at: number[]) { for (const i of at) yield solid(8, 6, ...(COLOURS[i] as [number, number, number])) },
    ...over,
  })

  it('writes every frame, in order, with the delays it was given', async () => {
    const { blob, frames, missing } = await encodeGif(job())
    expect(frames).toBe(3); expect(missing).toBe(0)
    const r = new GifReader(new Uint8Array(await blob.arrayBuffer()))
    expect(r.numFrames()).toBe(3)
    expect(r.frameInfo(0).delay).toBe(50)
    const px = new Uint8Array(8 * 6 * 4)
    r.decodeAndBlitFrameRGBA(1, px)
    expect(px[1]).toBeGreaterThan(150) // the second picture is green
    expect(px[0]).toBeLessThan(80)
  })

  it('reports progress for both passes and stops when asked', async () => {
    const seen: string[] = []
    await encodeGif(job({ onProgress: (_d, _o, phase) => { if (!seen.includes(phase)) seen.push(phase) } }))
    expect(seen).toEqual(['colours', 'frames'])
    await expect(encodeGif(job({ check: () => { throw new Error('stop') } }))).rejects.toThrow('stop')
  })

  it('skips frames that cannot be read and says so', async () => {
    const r = await encodeGif(job({ frames: async function* (at: number[]) { for (const i of at) yield i === 1 ? null : solid(8, 6, 200, 10, 10) } }))
    expect(r.missing).toBe(1)
  })
})
