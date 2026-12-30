// Text -> blocks. Markdown goes through `marked`, then into a small model of our own, so the layout never sees
// HTML. Pure: no DOM, runs in tests. Raw HTML is never rendered: its tags are dropped and its words are kept.
import { marked, type Token, type Tokens } from 'marked'

/** A stretch of words with one look. */
export interface Run { text: string; bold?: boolean; italic?: boolean; code?: boolean; strike?: boolean; link?: string; /** a line break */ br?: boolean }
export type Align = 'left' | 'center' | 'right'
export interface Item { /** [ ] or [x] lists */ task?: boolean; checked?: boolean; blocks: Block[] }
export type Block =
  | { t: 'heading'; level: number; runs: Run[] }
  | { t: 'para'; runs: Run[] }
  | { t: 'code'; text: string }
  /** plain text: every line stays where it is */
  | { t: 'plain'; text: string }
  | { t: 'quote'; blocks: Block[] }
  | { t: 'list'; ordered: boolean; start: number; loose: boolean; items: Item[] }
  | { t: 'hr' }
  | { t: 'table'; align: Align[]; head: Run[][]; rows: Run[][][] }

export interface Parsed { blocks: Block[]; /** pictures that could not be placed */ images: number; title?: string }

/** Tabs and odd characters out; what is left can be measured and drawn. */
export function clean(s: string): string {
  return s
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g, '')
}

const SAFE_LINK = /^(https?:\/\/|mailto:)/i

function inline(tokens: Token[] | undefined, st: Omit<Run, 'text'>, out: Run[], counter: { images: number }) {
  for (const t of tokens ?? []) {
    switch (t.type) {
      case 'text': case 'escape': {
        const x = t as Tokens.Text
        if (x.tokens?.length) inline(x.tokens, st, out, counter)
        else out.push({ ...st, text: x.text })
        break
      }
      case 'strong': inline((t as Tokens.Strong).tokens, { ...st, bold: true }, out, counter); break
      case 'em': inline((t as Tokens.Em).tokens, { ...st, italic: true }, out, counter); break
      case 'del': inline((t as Tokens.Del).tokens, { ...st, strike: true }, out, counter); break
      case 'codespan': out.push({ ...st, code: true, text: (t as Tokens.Codespan).text }); break
      case 'br': out.push({ text: '\n', br: true }); break
      case 'link': {
        const l = t as Tokens.Link
        inline(l.tokens, SAFE_LINK.test(l.href) ? { ...st, link: l.href } : st, out, counter)
        break
      }
      case 'image': {
        const alt = (t as Tokens.Image).text
        counter.images++
        out.push({ ...st, italic: true, text: alt ? `[${alt}]` : '[image]' })
        break
      }
      case 'html': break // the tag goes, the words around it stay
      default: { const raw = (t as { text?: string }).text; if (raw) out.push({ ...st, text: raw }) }
    }
  }
}

/** Words only: soft line breaks and runs of spaces become one space; the ends are trimmed. */
function tidy(runs: Run[]): Run[] {
  const out: Run[] = []
  for (const r of runs) {
    if (r.br) { out.push(r); continue }
    const text = r.text.replace(/\s+/g, ' ')
    if (text) out.push({ ...r, text })
  }
  // merge neighbours that look the same
  const merged: Run[] = []
  for (const r of out) {
    const p = merged[merged.length - 1]
    if (p && !p.br && !r.br && !!p.bold === !!r.bold && !!p.italic === !!r.italic && !!p.code === !!r.code && !!p.strike === !!r.strike && p.link === r.link) p.text += r.text
    else merged.push({ ...r })
  }
  while (merged.length && !merged[0].br && !merged[0].code) { merged[0].text = merged[0].text.replace(/^ +/, ''); if (merged[0].text) break; merged.shift() }
  while (merged.length) { const l = merged[merged.length - 1]; if (l.br) { merged.pop(); continue } if (!l.code) l.text = l.text.replace(/ +$/, ''); if (l.text) break; merged.pop() }
  return merged
}

const runsOf = (tokens: Token[] | undefined, counter: { images: number }, st: Omit<Run, 'text'> = {}) => { const o: Run[] = []; inline(tokens, st, o, counter); return tidy(o) }
const stripTags = (s: string) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, '')
const entities: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' }
const unentity = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => entities[m])

function blocksOf(tokens: Token[], counter: { images: number }): Block[] {
  const out: Block[] = []
  for (const t of tokens) {
    switch (t.type) {
      case 'heading': { const h = t as Tokens.Heading; out.push({ t: 'heading', level: Math.min(6, h.depth), runs: runsOf(h.tokens, counter) }); break }
      case 'paragraph': case 'text': {
        const p = t as Tokens.Paragraph
        const runs = p.tokens?.length ? runsOf(p.tokens, counter) : tidy([{ text: p.text }])
        if (runs.length) out.push({ t: 'para', runs })
        break
      }
      case 'code': out.push({ t: 'code', text: (t as Tokens.Code).text }); break
      case 'blockquote': out.push({ t: 'quote', blocks: blocksOf((t as Tokens.Blockquote).tokens, counter) }); break
      case 'hr': out.push({ t: 'hr' }); break
      case 'list': {
        const l = t as Tokens.List
        out.push({
          t: 'list', ordered: l.ordered, start: typeof l.start === 'number' ? l.start : 1, loose: l.loose,
          items: l.items.map((it) => ({ task: it.task || undefined, checked: it.checked, blocks: blocksOf(it.tokens.filter((x) => x.type !== 'checkbox'), counter) })),
        })
        break
      }
      case 'table': {
        const tb = t as Tokens.Table
        out.push({
          t: 'table', align: tb.align.map((a) => a ?? 'left') as Align[],
          head: tb.header.map((c) => runsOf(c.tokens, counter, { bold: true })),
          rows: tb.rows.map((r) => r.map((c) => runsOf(c.tokens, counter))),
        })
        break
      }
      case 'html': {
        const text = unentity(stripTags((t as Tokens.HTML).text)).split(/\n{2,}/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean)
        for (const s of text) out.push({ t: 'para', runs: [{ text: s }] })
        break
      }
      default: break // space, def
    }
  }
  return out
}

export function parseMarkdown(src: string): Parsed {
  const counter = { images: 0 }
  const blocks = blocksOf(marked.lexer(clean(src), { gfm: true }), counter)
  const first = blocks.find((b) => b.t === 'heading') as Extract<Block, { t: 'heading' }> | undefined
  return { blocks, images: counter.images, title: first?.runs.map((r) => r.text).join('') }
}

/** A text file: nothing is read into it, every line stays where it is. */
export function parsePlain(src: string): Parsed {
  const text = clean(src).replace(/\s+$/, '')
  return { blocks: text ? [{ t: 'plain', text }] : [], images: 0 }
}
