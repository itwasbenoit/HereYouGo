import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { paperName, cutsEvery, groupsFromCuts, loadPdf, pagesLabel, mergeParts, pagePlan, parseRanges, pickPages } from './ops.ts'

async function make(n: number, w = 200): Promise<Uint8Array> {
  const d = await PDFDocument.create()
  for (let i = 0; i < n; i++) d.addPage([w + i, 300])
  return d.save()
}
const sizes = async (b: Uint8Array) => (await PDFDocument.load(b)).getPages().map((p) => Math.round(p.getWidth()))

describe('parseRanges', () => {
  it('reads pages, ranges and open ends', () => {
    expect(parseRanges('1-3, 5, 8-', 9)).toEqual({ groups: [[0, 1, 2], [4], [7, 8]] })
    expect(parseRanges('-2', 5)).toEqual({ groups: [[0, 1]] })
  })
  it('explains what is wrong', () => {
    expect(parseRanges('x', 5)).toHaveProperty('error')
    expect(parseRanges('7', 5)).toEqual({ error: "Page 7 isn't in this PDF. It has 5" })
    expect(parseRanges('', 5)).toHaveProperty('error')
  })
})

describe('pdf operations', () => {
  it('merges in order', async () => {
    const out = await mergeParts([{ kind: 'pdf', bytes: await make(2, 100) }, { kind: 'pdf', bytes: await make(1, 500) }])
    expect(await sizes(out)).toEqual([100, 101, 500])
  })
  it('reorders, drops and turns pages', async () => {
    const src = await loadPdf(await make(3))
    const out = await pickPages(src, [{ page: 2, turn: 0 }, { page: 0, turn: 90 }])
    const doc = await PDFDocument.load(out)
    expect(doc.getPageCount()).toBe(2)
    expect(Math.round(doc.getPage(0).getWidth())).toBe(202)
    expect(doc.getPage(1).getRotation().angle).toBe(90)
  })
  it('places pictures on a page', () => {
    expect(pagePlan(400, 200, 'image')).toMatchObject({ pageW: 300, pageH: 150 })
    const a4 = pagePlan(100, 200, 'a4')
    expect(a4.pageW).toBeCloseTo(595.28)
    expect(a4.x).toBeGreaterThanOrEqual(24 - 0.01)
    expect(pagePlan(200, 100, 'letter').pageW).toBe(792) // wide picture, wide page
  })
})

describe('cuts', () => {
  it('turns cuts between pages into parts', () => {
    expect(groupsFromCuts([1, 3], 6)).toEqual([[0, 1], [2, 3], [4, 5]])
    expect(groupsFromCuts([], 6)).toEqual([])
    expect(groupsFromCuts([5, 9], 6)).toEqual([])
    expect(cutsEvery(2, 5)).toEqual([1, 3])
    expect(groupsFromCuts(cutsEvery(1, 3), 3)).toEqual([[0], [1], [2]])
    expect(pagesLabel([4, 0, 1, 2, 7])).toBe('1-3, 5, 8')
  })
})
it('names common paper', () => { expect(paperName(595.28, 841.89)).toBe('A4'); expect(paperName(792, 612)).toBe('Letter'); expect(paperName(300, 300)).toBe('') })

import { squeezeFor } from './compress.ts'
describe('squeezeFor', () => {
  it('leaves pictures alone at the top and squeezes harder going down', () => {
    expect(squeezeFor(1)).toBeNull()
    const a = squeezeFor(0.75)!, b = squeezeFor(0.3)!
    expect(a.jpeg).toBeGreaterThan(b.jpeg)
    expect(a.maxEdge).toBeGreaterThan(b.maxEdge)
    expect(squeezeFor(0.92)!.maxEdge).toBe(0)
  })
})
