import { describe, expect, it } from 'vitest'
import { detectKind, groupLabel } from './kinds.ts'
import { inspectImage } from './inspect.ts'
import { formatGps, formatTaken } from './metadata.ts'
import { planGroups, recommendFor, warningsFor, type PlanFile } from './planner.ts'

const b = (...n: (number | string)[]) => new Uint8Array(n.flatMap((x) => (typeof x === 'string' ? [...x].map((c) => c.charCodeAt(0)) : [x])))
const file = (id: string, bytes: Uint8Array, extra = {}): PlanFile => ({ id, meta: { kind: detectKind(bytes), ...extra } })
const heic = b(0, 0, 0, 0x18, 'ftypheic')
const mp4 = b(0, 0, 0, 0x18, 'ftypisom')
const pdf = b('%PDF-1.7')
const caps = { webpEncode: true, videoDecode: true }

describe('video actions', () => {
  it('offers GIF as the ready, recommended action for a video', () => {
    const [g] = planGroups([file('v', mp4)], caps)
    const gif = g.actions.find((a) => a.id === 'video:gif')!
    expect(gif.status).toBe('ready'); expect(gif.bench).toBe('gif'); expect(gif.recommended).toBe(true)
    expect(g.actions.find((a) => a.id === 'video:audio')?.status).toBe('ready')
    expect(g.actions.find((a) => a.id === 'video:mp4')?.media?.target).toBe('mp4')
  })
  it('says so plainly when this browser cannot read video', () => {
    const gif = planGroups([file('v', mp4)], { ...caps, videoDecode: false })[0].actions.find((a) => a.id === 'video:gif')!
    expect(gif.status).toBe('unavailable'); expect(gif.recommended).toBeFalsy()
  })
})

describe('detectKind', () => {
  it('knows the common families', () => {
    expect(detectKind(pdf)).toEqual({ family: 'pdf', format: 'pdf' })
    expect(detectKind(mp4)).toEqual({ family: 'video', format: 'mp4' })
    expect(detectKind(b(0, 0, 0, 0x14, 'ftypqt  '))).toEqual({ family: 'video', format: 'mov' })
    expect(detectKind(b(0x50, 0x4b, 3, 4))).toEqual({ family: 'archive', format: 'zip' })
    expect(detectKind(b('Rar!', 0x1a, 7, 0))).toEqual({ family: 'archive', format: 'rar' })
    expect(detectKind(b('ID3', 4))).toEqual({ family: 'audio', format: 'mp3' })
    expect(detectKind(b('hello there'))).toEqual({ family: 'unknown', format: 'unknown' })
  })
  it('labels groups in plain words', () => {
    expect(groupLabel({ family: 'image', format: 'heic' }, 3)).toBe('3 HEIC photos')
    expect(groupLabel({ family: 'image', format: 'png' }, 1)).toBe('1 PNG image')
    expect(groupLabel({ family: 'pdf', format: 'pdf' }, 2)).toBe('2 PDF')
    expect(groupLabel({ family: 'video', format: 'mp4' }, 2)).toBe('2 MP4 videos')
  })
})

describe('inspectImage', () => {
  it('finds alpha in PNG', () => {
    const png = (type: number) => { const x = new Uint8Array(40); x.set(b(0x89, 'PNG', 13, 10, 26, 10)); x[25] = type; return x }
    expect(inspectImage('png', png(6)).alpha).toBe(true)
    expect(inspectImage('png', png(2)).alpha).toBe(false)
  })
  it('finds animation in WebP and GIF', () => {
    const webp = new Uint8Array(30); webp.set(b('RIFF', 0, 0, 0, 0, 'WEBP', 'VP8X')); webp[20] = 0x12
    expect(inspectImage('webp', webp)).toEqual({ alpha: true, animated: true })
    const gif = b('GIF89a', 0, 0, 0x21, 0xf9, 4, 0, 0, 0x21, 0xf9, 4, 0, 0)
    expect(inspectImage('gif', gif).animated).toBe(true)
    expect(inspectImage('gif', b('GIF89a', 0, 0, 0x21, 0xf9, 4, 0, 0, 0)).animated).toBe(false)
  })
})

describe('planGroups', () => {
  it('groups by kind and recommends the obvious target', () => {
    const g = planGroups([file('a', heic), file('b', heic), file('c', pdf), file('d', mp4)], caps)
    expect(g.map((x) => x.label)).toEqual(['2 HEIC photos', '1 PDF', '1 MP4 video'])
    const heicActions = g[0].actions
    expect(heicActions.find((a) => a.recommended)?.to).toBe('jpeg')
    expect(heicActions.filter((a) => a.recommended)).toHaveLength(1)
    expect(g[1].actions).toEqual([]) // PDFs have their own workbench
  })
  it('offers every output format as a smaller version of itself', () => {
    const jpg = file('x', b(0xff, 0xd8, 0xff, 0xe0))
    const g = planGroups([jpg], caps)
    expect(g[0].actions.map((a) => a.to).filter(Boolean)).toEqual(['jpeg', 'png', 'webp'])
    expect(g[0].actions.find((a) => a.to === 'jpeg')?.title).toBe('Smaller JPG')
    expect(g[0].actions.find((a) => a.to === 'jpeg')?.recommended).toBeFalsy()
    const png = planGroups([file('p', b(0x89, 'PNG', 13, 10, 26, 10))], caps)
    expect(png[0].actions.find((a) => a.to === 'png')?.title).toBe('Smaller PNG')
  })
  it('puts every image format in one group and offers "Best for each" when files disagree', () => {
    const png = file('p', b(0x89, 'PNG', 13, 10, 26, 10), { alpha: true })
    const g = planGroups([file('a', heic), png, file('c', pdf)], caps)
    expect(g.map((x) => x.label)).toEqual(['2 images', '1 PDF'])
    const auto = g[0].actions.find((a) => a.to === 'auto')
    expect(auto?.recommended).toBe(true)
    expect(g[0].actions.filter((a) => a.recommended)).toHaveLength(1)
  })
  it('recommends per file', () => {
    expect(recommendFor({ kind: detectKind(heic) }, caps)).toBe('jpeg')
    expect(recommendFor({ kind: detectKind(b('GIF89a')), animated: true }, caps)).toBe('png')
    expect(recommendFor({ kind: detectKind(b(0xff, 0xd8, 0xff)) }, { webpEncode: false, videoDecode: true })).toBe('jpeg')
  })
  it('marks WebP unavailable and moves the recommendation when the browser cannot write it', () => {
    const jpg = file('x', b(0xff, 0xd8, 0xff, 0xe0))
    const g = planGroups([jpg], { webpEncode: false, videoDecode: true })
    expect(g[0].actions.find((a) => a.to === 'webp')?.status).toBe('unavailable')
    expect(g[0].actions.find((a) => a.recommended)?.to).toBe('jpeg')
  })
  it('keeps see-through images see-through when it can', () => {
    const png = file('p', b(0x89, 'PNG', 13, 10, 26, 10), { alpha: true })
    expect(planGroups([png], caps)[0].actions.find((a) => a.recommended)?.to).toBe('webp')
    const webp = file('w', b('RIFF', 0, 0, 0, 0, 'WEBP'), { alpha: true })
    expect(planGroups([webp], caps)[0].actions.find((a) => a.recommended)?.to).toBe('png')
  })
})

describe('warnings and formatting', () => {
  it('warns before the conversion loses something', () => {
    const png = file('p', b(0x89, 'PNG', 13, 10, 26, 10), { alpha: true }).meta
    expect(warningsFor(png, 'jpeg')).toEqual([]) // the fill colour option covers see-through areas
    expect(warningsFor(png, 'png')).toEqual([])
    const gif = { kind: detectKind(b('GIF89a')), animated: true }
    expect(warningsFor(gif, 'png')[0]).toMatch(/first picture/)
    expect(warningsFor({ kind: detectKind(heic), colorProfile: 'Display P3' }, 'jpeg')).toContain('Colours may look a little different')
  })
  it('prints the camera time without timezone shifts', () => {
    expect(formatTaken('2026:06:12 18:42:11')).toBe('12 Jun 2026, 18:42')
    expect(formatTaken(undefined)).toBeUndefined()
    expect(formatGps({ lat: 47.61, lon: -122.33 })).toBe('47.61° N, 122.33° W')
  })
})
