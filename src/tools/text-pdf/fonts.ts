// The fonts. They ship with the app (SIL Open Font License, see fonts/LICENSE-*.txt) and are read from our own
// origin, never from a font service. Latin is the common case, so the other scripts are only fetched when the text needs them.
import fontkit from '@pdf-lib/fontkit'
import type { Face, Family, Metrics } from './layout.ts'

type Font = ReturnType<typeof fontkit.create> & { hasGlyphForCodePoint(cp: number): boolean; unitsPerEm: number; layout(s: string): { glyphs: { advanceWidth: number }[] } }

const bundle = import.meta.glob('./fonts/*.woff', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>
export type FontLoader = (name: string) => Promise<Uint8Array>
export const loadFromBundle: FontLoader = async (name) => {
  const url = await bundle[`./fonts/${name}.woff`]?.()
  if (!url) throw new Error(`Missing font ${name}`)
  const r = await fetch(url)
  if (!r.ok) throw new Error(`Could not read font ${name}`)
  return new Uint8Array(await r.arrayBuffer())
}

/** Text that is not plain Latin: then Inter's other alphabets are loaded too. */
// eslint-disable-next-line no-control-regex
const NEEDS_MORE = /[^\u0001-\u00ff\u2000-\u206f\u20ac\u2122\u2190-\u2193\u2212]/u
/** Characters the fonts lack that read fine as plain ones. */
const LOOKALIKE: Record<string, string> = { '→': '->', '←': '<-', '↔': '<->', '⇒': '=>', '⇐': '<=', '⟶': '->', '✓': 'v', '✔': 'v', '✗': 'x', '✘': 'x', '−': '-' }
const EXTRA = ['latin-ext', 'cyrillic', 'greek', 'vietnamese']

/** Every font file that can draw this face, best first. Mono has no italic; Inter fills in what the family lacks. */
export function chainOf(face: Face, more: boolean): string[] {
  const w = face.bold ? 700 : 400
  const st = face.italic ? 'italic' : 'normal'
  const primary = face.family === 'serif' ? `source-serif-4-latin-${w}-${st}` : face.family === 'mono' ? `jetbrains-mono-latin-${w}-normal` : `inter-latin-${w}-${st}`
  const inter = (s: string) => `inter-${s}-${w}-${st}`
  return [...new Set([primary, inter('latin'), ...(more ? EXTRA.map(inter) : [])])]
}

const FACES: Face[] = [false, true].flatMap((bold) => [false, true].map((italic) => ({ bold, italic })) as { bold: boolean; italic: boolean }[]).flatMap((x) => (['sans', 'serif', 'mono'] as Family[]).map((family) => ({ family, ...x })))

/** The fonts for one document: which one draws each character, how wide it is, and what could not be drawn. */
export class FontBook implements Metrics {
  readonly bytes = new Map<string, Uint8Array>()
  private fonts = new Map<string, Font>()
  private memo = new Map<string, number>()
  private chains = new Map<string, string[]>()
  readonly missing = new Map<string, number>()
  private more = false

  static async open(load: FontLoader, families: Family[], text: string): Promise<FontBook> {
    const book = new FontBook()
    book.more = NEEDS_MORE.test(text)
    const names = new Set<string>()
    for (const f of FACES) if (families.includes(f.family)) for (const n of chainOf(f, book.more)) names.add(n)
    await Promise.all([...names].map(async (n) => { const b = await load(n); book.bytes.set(n, b); book.fonts.set(n, fontkit.create(b) as Font) }))
    return book
  }

  private chain(face: Face) {
    const key = `${face.family}${face.bold ? 'b' : ''}${face.italic ? 'i' : ''}`
    let c = this.chains.get(key)
    if (!c) { c = chainOf(face, this.more).filter((n) => this.fonts.has(n)); this.chains.set(key, c) }
    return c
  }

  /** The text cut into pieces that each have one font. Characters no font has are left out (and counted). */
  segments(face: Face, text: string, count = false): { font: string; text: string }[] {
    const chain = this.chain(face)
    const out: { font: string; text: string }[] = []
    for (const ch of text) {
      const cp = ch.codePointAt(0)!
      const font = chain.find((n) => this.fonts.get(n)!.hasGlyphForCodePoint(cp))
      const like = font ? undefined : LOOKALIKE[ch]
      if (like) { for (const part of this.segments(face, like)) { const last = out[out.length - 1]; if (last && last.font === part.font) last.text += part.text; else out.push(part) } continue }
      if (!font) { if (count) this.missing.set(ch, (this.missing.get(ch) ?? 0) + 1); continue }
      const last = out[out.length - 1]
      if (last && last.font === font) last.text += ch
      else out.push({ font, text: ch })
    }
    return out
  }

  /** In points. The same sum the PDF's own width table does: no kerning, so what we measure is what is drawn. */
  width(face: Face, size: number, text: string): number {
    const key = `${face.family}${face.bold}${face.italic}|${size}|${text}`
    const hit = this.memo.get(key)
    if (hit !== undefined) return hit
    let w = 0
    for (const s of this.segments(face, text)) {
      const f = this.fonts.get(s.font)!
      w += (f.layout(s.text).glyphs.reduce((a, g) => a + g.advanceWidth, 0) * size) / f.unitsPerEm
    }
    this.memo.set(key, w)
    return w
  }
}
