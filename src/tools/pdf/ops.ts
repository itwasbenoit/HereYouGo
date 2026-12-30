// PDF editing with pdf-lib. Pure bytes in, bytes out: no DOM, so it runs in tests too.
import { degrees, PDFDocument } from 'pdf-lib'
import type { Turn } from '../image-convert/edit.ts'
import { t } from '../../i18n/index.ts'
export type PageFit = 'image' | 'a4' | 'letter'
export type Part =
  | { kind: 'pdf'; bytes: Uint8Array }
  | { kind: 'image'; bytes: Uint8Array; format: 'jpeg' | 'png' }
/** One page of the result: which page of the source (0-based) and how far to turn it extra. */
export interface PageRef { page: number; turn: Turn }

export class LockedPdfError extends Error { constructor() { super(t('This PDF is locked with a password. Unlock it first, then try again.')) } }

export async function loadPdf(bytes: Uint8Array): Promise<PDFDocument> {
  try { return await PDFDocument.load(bytes, { updateMetadata: false }) }
  catch (e) { throw /encrypt/i.test(String((e as Error).message)) ? new LockedPdfError() : e }
}

const A4: [number, number] = [595.28, 841.89]
const LETTER: [number, number] = [612, 792]

/** Where a picture goes on its page. 'image' = a page as big as the picture; the others fit it inside a margin, turned to suit it. */
export function pagePlan(w: number, h: number, fit: PageFit) {
  if (fit === 'image') {
    const s = Math.min(0.75, 1190 / Math.max(w, h))
    return { pageW: w * s, pageH: h * s, x: 0, y: 0, w: w * s, h: h * s }
  }
  const [pw, ph] = fit === 'a4' ? A4 : LETTER
  const [pageW, pageH] = w > h ? [ph, pw] : [pw, ph]
  const margin = 24
  const s = Math.min((pageW - margin * 2) / w, (pageH - margin * 2) / h)
  return { pageW, pageH, x: (pageW - w * s) / 2, y: (pageH - h * s) / 2, w: w * s, h: h * s }
}

/** PDFs and pictures, in order, as one PDF. */
export async function mergeParts(parts: Part[], fit: PageFit = 'image'): Promise<Uint8Array> {
  const out = await PDFDocument.create()
  for (const p of parts) {
    if (p.kind === 'pdf') {
      const src = await loadPdf(p.bytes)
      for (const pg of await out.copyPages(src, src.getPageIndices())) out.addPage(pg)
    } else {
      const img = p.format === 'png' ? await out.embedPng(p.bytes) : await out.embedJpg(p.bytes)
      const plan = pagePlan(img.width, img.height, fit)
      out.addPage([plan.pageW, plan.pageH]).drawImage(img, { x: plan.x, y: plan.y, width: plan.w, height: plan.h })
    }
  }
  return out.save()
}

/** The chosen pages of one PDF, in the chosen order, each turned as asked. */
export async function pickPages(src: PDFDocument, refs: PageRef[]): Promise<Uint8Array> {
  const out = await PDFDocument.create()
  const copied = await out.copyPages(src, refs.map((r) => r.page))
  copied.forEach((pg, i) => {
    if (refs[i].turn) pg.setRotation(degrees((pg.getRotation().angle + refs[i].turn) % 360))
    out.addPage(pg)
  })
  return out.save()
}

/** "1-3, 5, 8-" -> [[0,1,2],[4],[7,8,...]]. Each part becomes its own file. */
export function parseRanges(text: string, total: number): { groups: number[][] } | { error: string } {
  const groups: number[][] = []
  for (const raw of text.split(/[,;]+/)) {
    const part = raw.trim()
    if (!part) continue
    const m = part.match(/^(\d*)\s*[-–]\s*(\d*)$/) ?? part.match(/^(\d+)$/)
    if (!m) return { error: t('"{part}" isn\'t a page or a range. Try 1-3, 5', { part }) }
    const a = m[2] === undefined ? +m[1] : m[1] ? +m[1] : 1
    const b = m[2] === undefined ? +m[1] : m[2] ? +m[2] : total
    if (a < 1 || b < 1) return { error: t('Pages start at 1') }
    const bad = Math.max(a, b)
    if (bad > total) return { error: t("Page {n} isn't in this PDF. It has {total}", { n: bad, total }) }
    const lo = Math.min(a, b), hi = Math.max(a, b)
    groups.push(Array.from({ length: hi - lo + 1 }, (_, i) => lo - 1 + i))
  }
  return groups.length ? { groups } : { error: t('Type the pages you want, like 1-3, 5') }
}


/** Cuts sit between pages: cut `b` means "after page b" (0-based). No cuts = nothing to split. */
export function groupsFromCuts(cuts: Iterable<number>, total: number): number[][] {
  const at = [...new Set(cuts)].filter((b) => b >= 0 && b < total - 1).sort((a, b) => a - b)
  if (!at.length) return []
  const out: number[][] = []
  let from = 0
  for (const b of [...at, total - 1]) { out.push(Array.from({ length: b - from + 1 }, (_, i) => from + i)); from = b + 1 }
  return out
}

/** The cuts that make parts of `n` pages: every 2 pages -> after pages 2, 4, 6... */
export const cutsEvery = (n: number, total: number): number[] => Array.from({ length: Math.max(0, Math.ceil(total / Math.max(1, n)) - 1) }, (_, i) => (i + 1) * n - 1)

/** [0,1,2,4] -> "1-3, 5" */
export function pagesLabel(pages: number[]): string {
  const p = [...pages].sort((a, b) => a - b), out: string[] = []
  for (let i = 0; i < p.length;) { let j = i; while (j + 1 < p.length && p[j + 1] === p[j] + 1) j++; out.push(j > i ? `${p[i] + 1}-${p[j] + 1}` : `${p[i] + 1}`); i = j + 1 }
  return out.join(', ')
}

/** "A4", "Letter"... for a page size in points (either way up). Empty when it is something else. */
export function paperName(w: number, h: number): string {
  const [a, b] = [Math.min(w, h), Math.max(w, h)]
  const is = (x: number, y: number) => Math.abs(a - x) < 4 && Math.abs(b - y) < 4
  return is(595, 842) ? 'A4' : is(612, 792) ? 'Letter' : is(612, 1008) ? 'Legal' : is(842, 1191) ? 'A3' : is(420, 595) ? 'A5' : ''
}
