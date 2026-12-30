// Text -> PDF: parse, lay out, draw. The text stays real text (selectable, searchable, with the fonts inside).
import fontkit from '@pdf-lib/fontkit'
import { beginText, endText, moveText, PDFDocument, PDFString, rgb, setFillingColor, setFontAndSize, showText, type PDFFont, type PDFName, type PDFPage } from 'pdf-lib'
import { parseMarkdown, parsePlain } from './blocks.ts'
import { FontBook, loadFromBundle, type FontLoader } from './fonts.ts'
import { layoutDocs, PAGES, type Family, type Op, type Style } from './layout.ts'

export interface DocInput { name: string; text: string; /** md: read it as Markdown; txt: every line stays as typed */ mode: 'md' | 'txt' }
export interface Settings { page: 'a4' | 'letter'; family: Family; size: number; margin: number; numbers: boolean }
export interface Built {
  bytes: Uint8Array
  pages: number
  /** pictures in the Markdown, which are not placed */
  images: number
  /** characters no font could draw, most common first */
  missing: string[]
}

export const DEFAULTS: Settings = { page: 'a4', family: 'sans', size: 11, margin: 56, numbers: false }

const color = (hex: string) => { const n = parseInt(hex.slice(1), 16); return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255) }

export async function buildPdf(docs: DocInput[], s: Settings, load: FontLoader = loadFromBundle): Promise<Built> {
  const parsed = docs.map((d) => (d.mode === 'md' ? parseMarkdown(d.text) : parsePlain(d.text)))
  const families: Family[] = [...new Set<Family>([s.family, 'mono'])]
  const book = await FontBook.open(load, families, docs.map((d) => d.text).join(''))
  const [pageW, pageH] = PAGES[s.page]
  const style: Style = { pageW, pageH, margin: s.margin, size: s.size, family: s.family, numbers: s.numbers }
  const laid = layoutDocs(parsed.map((p) => p.blocks), style, book)

  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const embedded = new Map<string, PDFFont>()
  const font = async (name: string) => { let f = embedded.get(name); if (!f) { f = await pdf.embedFont(book.bytes.get(name)!, { subset: true }); embedded.set(name, f) } return f }

  // Text goes straight into the page as drawing commands: pdf-lib's own drawText shapes every line two more times than we need.
  let keys = new Map<string, PDFName>()
  const draw = async (page: PDFPage, op: Op) => {
    if (op.t === 'text') {
      let x = op.x
      const segs = book.segments(op.face, op.text, true)
      for (const [i, seg] of segs.entries()) {
        const f = await font(seg.font)
        let key = keys.get(seg.font)
        if (!key) { key = page.node.newFontDictionary(f.name, f.ref); keys.set(seg.font, key) }
        page.pushOperators(beginText(), setFillingColor(color(op.color)), setFontAndSize(key, op.size), moveText(x, pageH - op.y), showText(f.encodeText(seg.text)), endText())
        if (i < segs.length - 1) x += book.width(op.face, op.size, seg.text)
      }
    } else if (op.t === 'rect') page.drawRectangle({ x: op.x, y: pageH - op.y - op.h, width: op.w, height: op.h, color: color(op.color) })
    else if (op.t === 'rule') page.drawLine({ start: { x: op.x1, y: pageH - op.y1 }, end: { x: op.x2, y: pageH - op.y2 }, thickness: op.w, color: color(op.color) })
    else {
      const ref = pdf.context.register(pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [op.x, pageH - op.y - op.h, op.x + op.w, pageH - op.y], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(op.url) } }))
      page.node.addAnnot(ref)
    }
  }
  for (const lp of laid) {
    const page = pdf.addPage([pageW, pageH])
    keys = new Map()
    for (const op of lp.under) await draw(page, op)
    for (const op of lp.ops) await draw(page, op)
  }
  const title = docs.length === 1 ? parsed[0].title ?? docs[0].name.replace(/\.[^.]+$/, '') : undefined
  if (title) pdf.setTitle(title)
  pdf.setProducer('HereYouGo'); pdf.setCreator('HereYouGo')
  const bytes = await pdf.save()
  return { bytes, pages: laid.length, images: parsed.reduce((n, p) => n + p.images, 0), missing: [...book.missing].sort((a, b) => b[1] - a[1]).map(([ch]) => ch) }
}
