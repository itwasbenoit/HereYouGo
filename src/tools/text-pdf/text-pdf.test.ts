import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { parseMarkdown, parsePlain } from './blocks.ts'
import { buildPdf, DEFAULTS } from './build.ts'
import { detectText } from '../../lib/kinds.ts'
import { decodeText } from './read.ts'
import { fitColumns, layoutDocs, type Metrics, type Op, type Style } from './layout.ts'

// The tests read the font files from disk. (Node's modules are not in the app's types, hence the loose import.)
const nodeFs = 'node:fs/promises'
const load = async (name: string) => {
  const { readFile } = (await import(/* @vite-ignore */ nodeFs)) as { readFile: (u: URL) => Promise<Uint8Array> }
  return new Uint8Array(await readFile(new URL(`./fonts/${name}.woff`, import.meta.url)))
}
/** every character is half the font size wide */
const fake: Metrics = { width: (_f, size, text) => Array.from(text).length * size * 0.5 }
const style: Style = { pageW: 400, pageH: 400, margin: 40, size: 10, family: 'sans', numbers: false }
const texts = (ops: Op[]) => ops.flatMap((o) => (o.t === 'text' ? [o] : []))

describe('markdown to blocks', () => {
  it('reads headings, emphasis, links, lists and code', () => {
    const p = parseMarkdown('# Title & more\n\nSome **bold** and `code` with [a link](https://x.org).\n\n- one\n- [x] two\n\n```\nlet a = 1 < 2\n```\n')
    expect(p.title).toBe('Title & more')
    expect(p.blocks.map((b) => b.t)).toEqual(['heading', 'para', 'list', 'code'])
    const para = p.blocks[1] as Extract<(typeof p.blocks)[number], { t: 'para' }>
    expect(para.runs.find((r) => r.bold)?.text).toBe('bold')
    expect(para.runs.find((r) => r.code)?.text).toBe('code')
    expect(para.runs.find((r) => r.link)?.link).toBe('https://x.org')
    const list = p.blocks[2] as Extract<(typeof p.blocks)[number], { t: 'list' }>
    expect(list.items[1].task).toBe(true)
    expect(list.items[1].checked).toBe(true)
    expect((p.blocks[3] as { text: string }).text).toBe('let a = 1 < 2')
  })
  it('drops raw HTML tags but keeps the words, and refuses unsafe links', () => {
    const p = parseMarkdown('Hi <b>there</b> [x](javascript:alert(1))\n\n<div>block <i>html</i></div>\n')
    const para = p.blocks[0] as Extract<(typeof p.blocks)[number], { t: 'para' }>
    expect(para.runs.map((r) => r.text).join('')).toContain('Hi there')
    expect(para.runs.some((r) => r.link)).toBe(false)
    expect(JSON.stringify(p.blocks)).not.toContain('<b>')
  })
  it('counts pictures it cannot place', () => { expect(parseMarkdown('![a cat](cat.png) and ![](x.png)').images).toBe(2) })
  it('plain text keeps its lines', () => { expect(parsePlain('a\n\n  b\n').blocks).toEqual([{ t: 'plain', text: 'a\n\n  b' }]) })
})

describe('layout', () => {
  it('wraps a paragraph inside the margins', () => {
    const [{ blocks }] = [parseMarkdown('word '.repeat(60))]
    const pages = layoutDocs([blocks], style, fake)
    const ts = texts(pages.flatMap((p) => p.ops))
    expect(ts.map((t) => t.text).join(' ').split(' ')).toHaveLength(60) // every word is there; the words of a line are one piece of text
    for (const t of ts) { expect(t.x).toBeGreaterThanOrEqual(40 - 0.01); expect(t.x + fake.width(t.face, t.size, t.text)).toBeLessThanOrEqual(360.01) }
    const ys = new Set(ts.map((t) => t.y))
    expect(ys.size).toBeGreaterThan(3)
  })
  it('starts a new page when one is full and keeps every line inside the page', () => {
    const md = Array.from({ length: 80 }, (_, i) => `Paragraph number ${i}`).join('\n\n')
    const pages = layoutDocs([parseMarkdown(md).blocks], style, fake)
    expect(pages.length).toBeGreaterThan(2)
    for (const p of pages) for (const t of texts(p.ops)) { expect(t.y).toBeGreaterThan(40); expect(t.y).toBeLessThan(400 - 40 + 4) }
    expect(texts(pages.flatMap((p) => p.ops)).map((t) => t.text).join(' ')).toContain('number 79')
  })
  it('does not leave a heading alone at the bottom of a page', () => {
    const md = Array.from({ length: 12 }, (_, i) => `Line ${i}`).join('\n\n') + '\n\n## Heading\n\nAfter it.'
    const pages = layoutDocs([parseMarkdown(md).blocks], style, fake)
    const last = pages[pages.length - 1]
    const onLast = texts(last.ops).map((t) => t.text)
    if (pages.length > 1) expect(onLast.includes('Heading') || !texts(pages[pages.length - 2].ops).some((t) => t.text === 'Heading')).toBe(true)
  })
  it('breaks a word longer than the line', () => {
    const pages = layoutDocs([parseMarkdown('x'.repeat(200)).blocks], style, fake)
    const ts = texts(pages[0].ops)
    expect(ts.length).toBeGreaterThan(1)
    for (const t of ts) expect(t.x + fake.width(t.face, t.size, t.text)).toBeLessThanOrEqual(360.01)
  })
  it('numbers the pages when asked', () => {
    const md = Array.from({ length: 60 }, (_, i) => `P ${i}`).join('\n\n')
    const pages = layoutDocs([parseMarkdown(md).blocks], { ...style, numbers: true }, fake)
    expect(texts(pages[1].ops).some((t) => t.text === '2')).toBe(true)
  })
  it('starts each file on its own page', () => {
    const pages = layoutDocs([parseMarkdown('one').blocks, parseMarkdown('two').blocks], style, fake)
    expect(pages).toHaveLength(2)
  })
  it('lays out tables, quotes and lists without leaving the page', () => {
    const md = '> quote text\n\n1. a\n2. b\n   - nested\n\n| a | b |\n|---|--:|\n| 1 | 2 |\n| long cell content here | 3 |\n'
    const pages = layoutDocs([parseMarkdown(md).blocks], style, fake)
    const all = texts(pages.flatMap((p) => p.ops)).map((t) => t.text).join('|')
    for (const w of ['quote', 'nested', 'long', '1.', '2.', '•']) expect(all).toContain(w)
  })
})

describe('table columns', () => {
  it('gives short columns what they need and shares the rest', () => {
    const w = fitColumns([20, 30, 40], [30, 50, 400], 200)
    expect(w[0]).toBeCloseTo(30); expect(w[1]).toBeCloseTo(50)
    expect(w.reduce((a, v) => a + v, 0)).toBeCloseTo(200)
  })
  it('spreads the room when everything fits, and never goes under the longest word', () => {
    expect(fitColumns([5, 5], [20, 60], 160).reduce((a, v) => a + v, 0)).toBeCloseTo(160)
    const w = fitColumns([40, 10], [300, 300], 120)
    expect(w[0]).toBeGreaterThanOrEqual(40); expect(w.reduce((a, v) => a + v, 0)).toBeCloseTo(120)
  })
})

describe('the PDF', () => {
  it('makes real pages with the text in them', async () => {
    const md = '# Hello\n\nA paragraph with **bold**, *italic*, `code` and a [link](https://example.com).\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n'
    const r = await buildPdf([{ name: 'a.md', text: md, mode: 'md' }], DEFAULTS, load)
    expect(r.pages).toBe(1)
    const pdf = await PDFDocument.load(r.bytes)
    expect(pdf.getPageCount()).toBe(1)
    expect(pdf.getTitle()).toBe('Hello')
    expect(r.bytes.length).toBeLessThan(120_000)
  })
  it('says which characters no font has', async () => {
    const r = await buildPdf([{ name: 'a.txt', text: 'Hello 日本 😀', mode: 'txt' }], DEFAULTS, load)
    expect(r.missing).toEqual(expect.arrayContaining(['日', '本', '😀']))
  })
  it('draws Cyrillic and Greek', async () => {
    const r = await buildPdf([{ name: 'a.txt', text: 'Привет, мир. Γειά σου', mode: 'txt' }], DEFAULTS, load)
    expect(r.missing).toEqual([])
  })
})

describe('finding and reading text files', () => {
  const bytes = (s: string) => new TextEncoder().encode(s)
  it('knows Markdown and text by name, if the bytes look like text', () => {
    expect(detectText('notes.MD', bytes('# hi'))).toEqual({ family: 'text', format: 'md' })
    expect(detectText('a.txt', bytes('hello\nworld\n'))).toEqual({ family: 'text', format: 'txt' })
    expect(detectText('a.txt', new Uint8Array([0x68, 0, 0x69]))).toBeUndefined()
    expect(detectText('a.txt', new Uint8Array(100).fill(3))).toBeUndefined()
    expect(detectText('a.bin', bytes('hello'))).toBeUndefined()
  })
  it('reads UTF-8, UTF-16 and old Windows text', () => {
    expect(decodeText(bytes('café'))).toBe('café')
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...bytes('hi')]))).toBe('hi')
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x68, 0, 0x69, 0]))).toBe('hi')
    expect(decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9]))).toBe('café')
  })
})
