import { afterEach, describe, expect, it, vi } from 'vitest'
import { PART_BYTES, type Model } from './models.ts'
import { fetchModel, sha256 } from './store.ts'

// a model of two parts (the first is full size), made of known bytes
const size = PART_BYTES + 700
const bytes = new Uint8Array(size).map((_, i) => i % 251)
const model = async (over: Partial<Model> = {}): Promise<Model> => ({ id: 't', label: 'test model', bytes: size, sha256: await sha256(bytes.buffer), parts: ['/models/t/0.bin', '/models/t/1.bin'], source: 't', ...over })
const serve = (body: Uint8Array, status = 200) => vi.stubGlobal('fetch', vi.fn(async (url: string) => {
  const part = url.endsWith('0.bin') ? body.slice(0, PART_BYTES) : body.slice(PART_BYTES)
  return new Response(new ReadableStream({ start(c) { c.enqueue(part.slice(0, 300)); c.enqueue(part.slice(300)); c.close() } }), { status })
}))

afterEach(() => vi.unstubAllGlobals())

describe('fetchModel', () => {
  it('downloads every part, reports progress and returns the bytes', async () => {
    serve(bytes)
    const seen: number[] = []
    const r = await fetchModel(await model(), (f) => seen.push(f))
    expect(new Uint8Array(r.bytes)).toEqual(bytes)
    expect(r.cached).toBe(false)
    expect(seen.at(-1)).toBe(1)
    expect(seen).toEqual([...seen].sort((a, b) => a - b))
  })
  it('refuses a file that is not the pinned one', async () => {
    serve(bytes)
    await expect(fetchModel(await model({ sha256: '0'.repeat(64) }), () => {})).rejects.toThrow(/did not download correctly/)
  })
  it('refuses a part that is the wrong length', async () => {
    serve(bytes.slice(0, size - 5))
    await expect(fetchModel(await model(), () => {})).rejects.toThrow(/not the file we expected/)
  })
  it('says so in plain words when the server says no', async () => {
    serve(bytes, 404)
    await expect(fetchModel(await model(), () => {})).rejects.toThrow(/Could not get the test model \(error 404\)/)
  })
  it('says so in plain words when there is no internet', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    await expect(fetchModel(await model(), () => {})).rejects.toThrow(/internet connection/)
  })
})
