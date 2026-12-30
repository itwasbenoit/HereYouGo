// Blocks -> pages. Pure: all it needs to know about fonts is how wide a piece of text is (`Metrics`), so it runs in
// tests with made-up widths and in the page with the real ones. Everything is in PDF points; y counts DOWN from the top.
import type { Align, Block, Run } from './blocks.ts'

export type Family = 'sans' | 'serif' | 'mono'
export interface Face { family: Family; bold: boolean; italic: boolean }
export interface Metrics { width(face: Face, size: number, text: string): number }
export interface Style { pageW: number; pageH: number; margin: number; size: number; family: Family; numbers: boolean }

export type Op =
  | { t: 'text'; x: number; y: number; face: Face; size: number; color: string; text: string }
  | { t: 'rect'; x: number; y: number; w: number; h: number; color: string }
  | { t: 'rule'; x1: number; y1: number; x2: number; y2: number; w: number; color: string }
  | { t: 'link'; x: number; y: number; w: number; h: number; url: string }
/** `under` is painted first (backgrounds), then `ops`. */
export interface LaidPage { under: Op[]; ops: Op[] }

export const PAGES = { a4: [595.28, 841.89], letter: [612, 792] } as const
const INK = '#1b1b1b', MUTED = '#5c5a55', LINK = '#1a55c2', CODE_BG = '#f3f1ec', CODE_FG = '#2b2a27', BAR = '#cfc8bb', RULE = '#d9d4c9', HEAD_BG = '#f1eee8'
const HEADING = [2.05, 1.6, 1.3, 1.12, 1, 1]

interface Atom { text: string; face: Face; size: number; color: string; sp: number; w: number; code?: boolean; link?: string; strike?: boolean; br?: boolean }
interface Placed { a: Atom; x: number; w: number }
interface Line { items: Placed[]; w: number }
interface Base { family: Family; size: number; color: string; bold?: boolean; italic?: boolean }
interface Ctx { x: number; w: number; color: string; tight: boolean }
interface Deco { x: number; w: number; padY: number; color: string; y0: number }
interface Marker { text: string; x: number; face: Face; size: number; color: string }

const plain = (family: Family, bold = false, italic = false): Face => ({ family, bold, italic })

/** Runs of words with a look -> words that know how wide they are. `keep` = spaces stay as typed (plain text). */
function atomsOf(runs: Run[], b: Base, m: Metrics): Atom[] {
  const out: Atom[] = []
  let pending = 0
  for (const r of runs) {
    if (r.br) { out.push({ text: '', face: plain(b.family), size: b.size, color: b.color, sp: 0, w: 0, br: true }); pending = 0; continue }
    const code = !!r.code
    const face: Face = code ? plain('mono', !!(r.bold || b.bold)) : plain(b.family, !!(r.bold || b.bold), !!(r.italic || b.italic))
    const size = code ? b.size * 0.9 : b.size
    const color = r.link ? LINK : code ? CODE_FG : b.color
    const add = (text: string) => { out.push({ text, face, size, color, sp: Math.min(1, pending), w: m.width(face, size, text) + (code ? 3 : 0), code, link: r.link, strike: r.strike }); pending = 0 }
    if (code) { if (r.text.startsWith(' ')) pending = 1; const t = r.text.trim(); if (t) add(t); if (r.text.endsWith(' ')) pending = 1; continue }
    for (const part of r.text.split(/( +)/)) {
      if (!part) continue
      if (part[0] === ' ') pending += part.length
      else add(part)
    }
  }
  return out
}

function breakLines(atoms: Atom[], width: number, spW: number, m: Metrics): Line[] {
  const lines: Line[] = []
  let cur: Line = { items: [], w: 0 }
  const push = () => { lines.push(cur); cur = { items: [], w: 0 } }
  for (const a of atoms) {
    if (a.br) { push(); continue }
    const gap = cur.items.length ? a.sp * spW : 0
    if (cur.items.length && cur.w + gap + a.w > width + 0.01) push()
    const g = cur.items.length ? a.sp * spW : 0
    if (a.w <= width + 0.01) { cur.items.push({ a, x: cur.w + g, w: a.w }); cur.w += g + a.w; continue }
    // wider than a whole line (a long address, a long word): cut it where it runs out
    if (cur.items.length) push()
    let piece = '', pw = 0, first = true
    for (const ch of Array.from(a.text)) {
      const cw = m.width(a.face, a.size, ch)
      if (piece && pw + cw > width) { cur.items.push({ a: { ...a, text: piece, w: pw, sp: first ? a.sp : 0 }, x: 0, w: pw }); cur.w = pw; push(); piece = ''; pw = 0; first = false }
      piece += ch; pw += cw
    }
    if (piece) { cur.items.push({ a: { ...a, text: piece, w: pw, sp: 0 }, x: 0, w: pw }); cur.w = pw }
  }
  if (cur.items.length || !lines.length) push()
  return lines
}

class Flow {
  pages: LaidPage[] = []
  y = 0
  gap = 0
  private floor = 0
  private decos: Deco[] = []
  marker?: Marker
  readonly s: Style
  readonly m: Metrics
  constructor(s: Style, m: Metrics) { this.s = s; this.m = m; this.pages.push({ under: [], ops: [] }); this.y = this.floor = s.margin }
  get top() { return this.s.margin }
  get bottom() { return this.s.pageH - this.s.margin }
  get page() { return this.pages[this.pages.length - 1] }
  atTop() { return this.y <= this.floor + 0.01 }
  space(g: number) { this.gap = Math.max(this.gap, g) }

  newPage() {
    this.closeDecos()
    this.pages.push({ under: [], ops: [] })
    this.y = this.top; this.gap = 0
    for (const d of this.decos) { d.y0 = this.top; this.y = Math.max(this.y, this.top + d.padY) }
    this.floor = this.y
  }
  /** The look of a block that goes on behind its lines (a bar, a shaded box) ends where the page ends, and starts again on the next. */
  private closeDecos() { for (const d of this.decos) if (this.y > d.y0) this.page.under.push({ t: 'rect', x: d.x, y: d.y0, w: d.w, h: this.y - d.y0, color: d.color }) }
  begin(d: Omit<Deco, 'y0'>) { this.flushGap(); const deco = { ...d, y0: this.y }; this.decos.push(deco); this.y += d.padY; this.floor = Math.max(this.floor, this.y) }
  end() {
    const d = this.decos.pop()!
    this.y += d.padY
    if (this.y > d.y0) this.page.under.push({ t: 'rect', x: d.x, y: d.y0, w: d.w, h: this.y - d.y0, color: d.color })
    this.gap = 0
  }
  flushGap() { if (!this.atTop()) this.y += this.gap; this.gap = 0 }
  /** Make room for the next `h`: a new page if it would not fit. Used to keep a heading with what follows. */
  ensure(h: number) { if (!this.atTop() && this.y + this.gap + h > this.bottom + 0.01) this.newPage() }
  /** A line box of height `h`: where its top is. */
  place(h: number): number {
    if (!this.atTop() && this.y + this.gap + h > this.bottom + 0.01) this.newPage()
    else if (!this.atTop()) this.y += this.gap
    this.gap = 0
    const y0 = this.y
    this.y += h
    if (this.marker) { const k = this.marker; this.marker = undefined; this.page.ops.push({ t: 'text', x: k.x, y: y0 + h / 2 + k.size * 0.35, face: k.face, size: k.size, color: k.color, text: k.text }) }
    return y0
  }

  drawLine(l: Line, x: number, y0: number, lh: number, w: number, size: number, align: Align = 'left') {
    const base = y0 + lh / 2 + size * 0.35
    const off = align === 'center' ? (w - l.w) / 2 : align === 'right' ? w - l.w : 0
    let last: Placed | undefined
    let run: Extract<Op, { t: 'text' }> | undefined // plain words one after another are one piece of text: far fewer drawing commands
    for (const it of l.items) {
      const { a, x: dx, w: aw } = it
      const ax = x + off + dx
      // two words of one link are underlined as one, spaces too
      const from = last && last.a.link === a.link && a.link ? x + off + last.x + last.w : ax
      if (a.code) this.page.under.push({ t: 'rect', x: ax, y: base - a.size * 0.95, w: aw, h: a.size * 1.3, color: CODE_BG })
      const plainWord = !a.code && !a.link && !a.strike
      const gap = last && run ? it.x - (last.x + last.w) : -1
      const spW = run ? this.m.width(run.face, run.size, ' ') : 1
      const k = Math.round(gap / spW)
      if (plainWord && run && run.face.family === a.face.family && run.face.bold === a.face.bold && run.face.italic === a.face.italic && run.size === a.size && run.color === a.color && gap >= 0 && k >= 0 && Math.abs(gap - k * spW) < 0.01) run.text += ' '.repeat(k) + a.text
      else {
        run = { t: 'text', x: a.code ? ax + 1.5 : ax, y: base, face: a.face, size: a.size, color: a.color, text: a.text }
        this.page.ops.push(run)
        if (!plainWord) run = undefined
      }
      if (a.link) {
        this.page.ops.push({ t: 'link', x: ax, y: base - a.size * 0.9, w: aw, h: a.size * 1.2, url: a.link })
        this.page.ops.push({ t: 'rule', x1: from, y1: base + a.size * 0.14, x2: ax + aw, y2: base + a.size * 0.14, w: 0.6, color: LINK })
      }
      if (a.strike) this.page.ops.push({ t: 'rule', x1: ax, y1: base - a.size * 0.28, x2: ax + aw, y2: base - a.size * 0.28, w: 0.7, color: a.color })
      last = it
    }
  }

  /** Lines of one block, over as many pages as it takes. A paragraph never leaves one line alone at the top or the bottom of a page. */
  lines(lines: Line[], o: { x: number; w: number; size: number; lh: number; align?: Align; widow?: boolean }) {
    let i = 0
    while (i < lines.length) {
      const left = lines.length - i
      const g = this.atTop() ? 0 : this.gap
      const fit = Math.floor((this.bottom - this.y - g + 0.01) / o.lh)
      let take = left
      if (fit < left) {
        take = fit
        if (o.widow !== false && !this.atTop()) {
          if (left - take < 2) take = left - 2
          if (take < 2) take = 0
        } else if (this.atTop()) take = Math.max(1, take)
      }
      if (take <= 0) { this.newPage(); continue }
      for (let k = 0; k < take; k++) { const y0 = this.place(o.lh); this.drawLine(lines[i + k], o.x, y0, o.lh, o.w, o.size, o.align) }
      i += take
      if (i < lines.length) this.newPage()
    }
  }
}

/** Plain text: leading spaces are kept (wrapped lines hang under them), everything else wraps like a paragraph. */
function plainLines(text: string, st: Style, c: Ctx, m: Metrics): Line[] {
  const face = plain(st.family)
  const spW = m.width(face, st.size, ' ')
  const out: Line[] = []
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+$/, '')
    if (!line) { out.push({ items: [], w: 0 }); continue }
    const indent = line.match(/^ */)![0].length
    const atoms: Atom[] = []
    let pending = 0
    for (const part of line.slice(indent).split(/( +)/)) {
      if (!part) continue
      if (part[0] === ' ') pending += part.length
      else { atoms.push({ text: part, face, size: st.size, color: INK, sp: pending, w: m.width(face, st.size, part) }); pending = 0 }
    }
    const pad = indent * spW
    const wrapped = breakLines(atoms, Math.max(c.w - pad, st.size * 4), spW, m)
    for (const l of wrapped) out.push({ items: l.items.map((p) => ({ ...p, x: p.x + pad })), w: l.w + pad })
  }
  return out
}

function layoutBlock(f: Flow, b: Block, c: Ctx, st: Style) {
  const m = f.m, size = st.size
  const after = c.tight ? size * 0.25 : size * 0.75
  switch (b.t) {
    case 'para': {
      const base: Base = { family: st.family, size, color: c.color }
      const lines = breakLines(atomsOf(b.runs, base, m), c.w, m.width(plain(st.family), size, ' '), m)
      f.lines(lines, { x: c.x, w: c.w, size, lh: size * 1.5 })
      f.space(after)
      break
    }
    case 'heading': {
      const hs = size * HEADING[b.level - 1]
      const base: Base = { family: st.family, size: hs, color: b.level === 6 ? MUTED : '#000', bold: true }
      const lines = breakLines(atomsOf(b.runs, base, m), c.w, m.width(plain(st.family, true), hs, ' '), m)
      f.space(size * (b.level <= 2 ? 1.5 : 1.1))
      f.ensure(Math.min(lines.length, 2) * hs * 1.3 + size * 0.5 + size * 3)
      f.lines(lines, { x: c.x, w: c.w, size: hs, lh: hs * 1.3 })
      f.space(size * 0.5)
      break
    }
    case 'plain': {
      f.lines(plainLines(b.text, st, c, m), { x: c.x, w: c.w, size, lh: size * 1.45, widow: false })
      break
    }
    case 'code': {
      const cs = size * 0.88, lh = cs * 1.45, padX = 9
      const face = plain('mono'), inner = c.w - padX * 2
      const out: Line[] = []
      for (const raw of b.text.replace(/\s+$/, '').split('\n')) {
        const line = raw.replace(/\s+$/, '')
        if (!line) { out.push({ items: [], w: 0 }); continue }
        const atom: Atom = { text: line, face, size: cs, color: CODE_FG, sp: 0, w: m.width(face, cs, line) }
        out.push(...breakLines([atom], inner, 0, m))
      }
      f.begin({ x: c.x, w: c.w, padY: 8, color: CODE_BG })
      f.lines(out, { x: c.x + padX, w: inner, size: cs, lh, widow: false })
      f.end()
      f.space(after)
      break
    }
    case 'quote': {
      f.begin({ x: c.x + 1, w: 3, padY: 0, color: BAR })
      layoutBlocks(f, b.blocks, { ...c, x: c.x + 15, w: c.w - 15, color: MUTED }, st)
      f.end()
      f.space(after)
      break
    }
    case 'hr': {
      f.space(size * 0.9)
      const y0 = f.place(1)
      f.page.ops.push({ t: 'rule', x1: c.x, y1: y0 + 0.5, x2: c.x + c.w, y2: y0 + 0.5, w: 0.8, color: BAR })
      f.space(size * 0.9)
      break
    }
    case 'list': {
      const markers = b.items.map((it, i) => it.task ? { text: it.checked ? '[x]' : '[ ]', mono: true } : b.ordered ? { text: `${b.start + i}.`, mono: false } : { text: '•', mono: false })
      const faceOf = (k: { mono: boolean }) => plain(k.mono ? 'mono' : st.family)
      const ms = b.items.map((_, i) => m.width(faceOf(markers[i]), markers[i].mono ? size * 0.85 : size, markers[i].text))
      const indent = Math.max(size * 1.6, Math.max(...ms) + size * 0.7)
      b.items.forEach((it, i) => {
        const k = markers[i]
        const msz = k.mono ? size * 0.85 : size
        f.marker = { text: k.text, x: b.ordered || k.mono ? c.x + indent - size * 0.45 - ms[i] : c.x + indent - size * 1.0, face: faceOf(k), size: msz, color: k.mono ? MUTED : c.color }
        layoutBlocks(f, it.blocks, { ...c, x: c.x + indent, w: c.w - indent, tight: !b.loose }, st)
        if (f.marker) { f.place(size * 1.5) }
        if (i < b.items.length - 1) f.space(b.loose ? size * 0.55 : size * 0.22)
      })
      f.space(after)
      break
    }
    case 'table': layoutTable(f, b, c, st); f.space(after); break
  }
}

function layoutBlocks(f: Flow, blocks: Block[], c: Ctx, st: Style) { for (const b of blocks) layoutBlock(f, b, c, st) }

/** Column widths: small columns keep what they need on one line, the wide ones share what is left, and none goes under its longest word. */
export function fitColumns(min: number[], max: number[], room: number): number[] {
  const n = max.length
  const sumMax = max.reduce((a, v) => a + v, 0), sumMin = min.reduce((a, v) => a + v, 0)
  if (sumMax <= room) return max.map((w) => w + (room - sumMax) * (sumMax ? w / sumMax : 1 / n)) // everything fits: spread the rest
  if (sumMin >= room) return min.map((w) => (room * w) / (sumMin || 1))
  const w = Array<number>(n).fill(0)
  let left = room
  let rest = max.map((_, i) => i).sort((a, b) => max[a] - max[b])
  while (rest.length && max[rest[0]] <= left / rest.length) { w[rest[0]] = max[rest[0]]; left -= max[rest[0]]; rest = rest.slice(1) }
  // what is left is shared by how much each wants; a column never gets less than its longest word
  for (let round = 0; round < n && rest.length; round++) {
    const want = rest.reduce((a, i) => a + max[i], 0)
    const low = rest.filter((i) => (left * max[i]) / want < min[i])
    if (!low.length) break
    for (const i of low) { w[i] = min[i]; left -= min[i] }
    rest = rest.filter((i) => !low.includes(i))
  }
  const want = rest.reduce((a, i) => a + max[i], 0)
  for (const i of rest) w[i] = (left * max[i]) / want
  return w
}

function layoutTable(f: Flow, b: Extract<Block, { t: 'table' }>, c: Ctx, st: Style) {
  const m = f.m, size = st.size, padX = 6, padY = 3.5, lh = size * 1.4
  const cols = Math.max(b.align.length, b.head.length, ...b.rows.map((r) => r.length), 1)
  const spW = m.width(plain(st.family), size, ' ')
  const cell = (runs: Run[] | undefined, head: boolean) => atomsOf(runs ?? [], { family: st.family, size, color: c.color, bold: head }, m)
  const grid = [b.head, ...b.rows].map((r, ri) => Array.from({ length: cols }, (_, ci) => cell(r[ci], ri === 0)))
  const maxW = Array<number>(cols).fill(0), minW = Array<number>(cols).fill(0)
  for (const row of grid) row.forEach((atoms, ci) => {
    let w = 0
    atoms.forEach((a, i) => { w += (i ? a.sp * spW : 0) + a.w; minW[ci] = Math.max(minW[ci], Math.min(a.w, c.w / 3)) })
    maxW[ci] = Math.max(maxW[ci], w)
  })
  const room = c.w - cols * padX * 2
  const inner = fitColumns(minW, maxW, room)
  const colW = inner.map((w) => w + padX * 2)
  const xs = colW.reduce<number[]>((acc, _w, i) => { acc.push(i ? acc[i - 1] + colW[i - 1] : c.x); return acc }, [])
  const total = colW.reduce((a, v) => a + v, 0)
  const rows = grid.map((r) => {
    const cells = r.map((atoms, ci) => breakLines(atoms, Math.max(inner[ci], 1), spW, m))
    return { cells, h: Math.max(1, ...cells.map((l) => l.length)) * lh + padY * 2 }
  })
  const draw = (row: (typeof rows)[number], head: boolean) => {
    const y0 = f.place(row.h)
    if (head) f.page.under.push({ t: 'rect', x: c.x, y: y0, w: total, h: row.h, color: HEAD_BG })
    row.cells.forEach((lines, ci) => lines.forEach((l, li) => f.drawLine(l, xs[ci] + padX, y0 + padY + li * lh, lh, inner[ci], size, b.align[ci] ?? 'left')))
    f.page.ops.push({ t: 'rule', x1: c.x, y1: y0 + row.h, x2: c.x + total, y2: y0 + row.h, w: head ? 1 : 0.5, color: head ? BAR : RULE })
  }
  f.ensure(rows[0].h + (rows[1]?.h ?? 0))
  draw(rows[0], true)
  for (let i = 1; i < rows.length; i++) {
    if (!f.atTop() && f.y + f.gap + rows[i].h > f.bottom + 0.01) { f.newPage(); draw(rows[0], true) }
    draw(rows[i], false)
  }
}

/** All the documents, one after the other, each starting on a new page. */
export function layoutDocs(docs: Block[][], st: Style, m: Metrics): LaidPage[] {
  const f = new Flow(st, m)
  const c: Ctx = { x: st.margin, w: st.pageW - st.margin * 2, color: INK, tight: false }
  docs.forEach((blocks, i) => {
    if (i && !f.atTop()) f.newPage()
    layoutBlocks(f, blocks, c, st)
    f.gap = 0
  })
  if (st.numbers) {
    const face = plain(st.family === 'mono' ? 'mono' : 'sans')
    f.pages.forEach((p, i) => {
      const text = String(i + 1), w = m.width(face, 9, text)
      p.ops.push({ t: 'text', x: (st.pageW - w) / 2, y: st.pageH - st.margin / 2 + 3, face, size: 9, color: MUTED, text })
    })
  }
  return f.pages
}
