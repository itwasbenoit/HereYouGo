import { describe, expect, it, vi } from 'vitest'
import { JobBoard } from './jobs.ts'

const later = <T>() => { let ok!: (v: T) => void, no!: (e: unknown) => void; const p = new Promise<T>((a, b) => { ok = a; no = b }); return { p, ok, no } }
const cancelled = () => Object.assign(new Error('Stopped.'), { code: 'cancelled' })

describe('JobBoard', () => {
  it('runs, reports progress and keeps the result with the settings it was made from', async () => {
    const b = new JobBoard<string>()
    const seen: (number | undefined)[] = []
    b.subscribe(() => seen.push(b.get('a').progress))
    await b.start('a', 'k1', async ({ report }) => { report(0.5); return 'done' })
    expect(seen).toContain(0.5)
    expect(b.get('a')).toMatchObject({ out: 'done', madeFrom: 'k1', progress: undefined })
    expect(b.fresh('a', 'k1')).toBe(true); expect(b.fresh('a', 'k2')).toBe(false)
  })

  it('cancel stops the work, keeps the old result and is not an error', async () => {
    const release = vi.fn(), stop = vi.fn()
    const b = new JobBoard<string>({ release })
    await b.start('a', 'k1', async () => 'first')
    const w = later<string>()
    const run = b.start('a', 'k2', ({ onCancel }) => { onCancel(() => { stop(); w.no(cancelled()) }); return w.p })
    expect(b.busy('a')).toBe(true)
    b.cancel('a')
    await run
    expect(stop).toHaveBeenCalled(); expect(b.busy('a')).toBe(false)
    expect(b.get('a')).toMatchObject({ out: 'first', madeFrom: 'k1' }); expect(b.get('a').failed).toBeUndefined()
    expect(release).not.toHaveBeenCalled()
  })

  it('starting again stops the run before and releases the result it replaces', async () => {
    const release = vi.fn()
    const b = new JobBoard<string>({ release })
    const w1 = later<string>()
    const r1 = b.start('a', 'k1', ({ onCancel }) => { onCancel(() => w1.no(cancelled())); return w1.p })
    const r2 = b.start('a', 'k2', async () => 'second')
    await Promise.all([r1, r2])
    expect(b.get('a').out).toBe('second')
    await b.start('a', 'k3', async () => 'third')
    expect(release).toHaveBeenCalledWith('second')
  })

  it('a run that finishes after it was replaced is released, never shown', async () => {
    const release = vi.fn()
    const b = new JobBoard<string>({ release })
    const w1 = later<string>()
    const r1 = b.start('a', 'k1', () => w1.p)
    await b.start('a', 'k2', async () => 'new')
    w1.ok('late'); await r1
    expect(release).toHaveBeenCalledWith('late'); expect(b.get('a').out).toBe('new')
  })

  it('says why it failed, and a new run clears that', async () => {
    const b = new JobBoard<string>()
    await b.start('a', 'k', async () => { throw new Error('No picture in this file.') })
    expect(b.get('a').failed).toBe('No picture in this file.')
    await b.start('a', 'k', async () => 'ok')
    expect(b.get('a').failed).toBeUndefined()
  })

  it('keeps the screen awake while anything runs, then lets go', async () => {
    const let_go = vi.fn(), keep = vi.fn(async () => let_go)
    const b = new JobBoard<string>({ keepAwake: keep })
    await b.start('a', 'k', async () => 'x')
    expect(keep).toHaveBeenCalledTimes(1); expect(let_go).toHaveBeenCalledTimes(1)
  })

  it('drop and dispose free every result', async () => {
    const release = vi.fn()
    const b = new JobBoard<string>({ release })
    await b.start('a', 'k', async () => 'A'); await b.start('b', 'k', async () => 'B')
    b.drop('a'); expect(release).toHaveBeenCalledWith('A'); expect(b.get('a')).toEqual({})
    b.dispose(); expect(release).toHaveBeenCalledWith('B')
  })
})
