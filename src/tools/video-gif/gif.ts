// A small GIF89a writer: one shared palette, frames that only contain what changed, and a proper LZW coder.
// Pure: no DOM, runs in tests and in the worker.

/** GIF's variable-width LZW. `minCodeSize` is bits per pixel (2..8). Returns the raw code stream (not yet in blocks). */
export function lzw(pixels: Uint8Array, minCodeSize: number): Uint8Array {
  const clear = 1 << minCodeSize, eoi = clear + 1
  const out = new Uint8Array(Math.ceil(pixels.length * 1.5) + 64)
  let o = 0, buf = 0, nbits = 0
  let codeSize = minCodeSize + 1, maxCode = (1 << codeSize) - 1, next = eoi + 1
  const HS = 12289 // prime, comfortably more than the 4096 entries a table can hold
  const hk = new Int32Array(HS).fill(-1), hv = new Int32Array(HS)
  const put = (code: number) => {
    buf |= code << nbits; nbits += codeSize
    while (nbits >= 8) { out[o++] = buf & 255; buf >>>= 8; nbits -= 8 }
  }
  put(clear)
  if (!pixels.length) { put(eoi); if (nbits) out[o++] = buf & 255; return out.subarray(0, o) }
  let prefix = pixels[0]
  for (let i = 1; i < pixels.length; i++) {
    const c = pixels[i], k = (prefix << 8) | c
    let h = (Math.imul(k, 2654435761) >>> 0) % HS
    while (hk[h] !== -1 && hk[h] !== k) h = (h + 1) % HS
    if (hk[h] === k) { prefix = hv[h]; continue }
    put(prefix)
    if (next < 4096) {
      if (next > maxCode) { codeSize++; maxCode = (1 << codeSize) - 1 }
      hk[h] = k; hv[h] = next++
    } else {
      put(clear); hk.fill(-1); codeSize = minCodeSize + 1; maxCode = (1 << codeSize) - 1; next = eoi + 1
    }
    prefix = c
  }
  put(prefix)
  if (next > maxCode && next < 4096) { codeSize++; maxCode = (1 << codeSize) - 1 }
  put(eoi)
  if (nbits) out[o++] = buf & 255
  return out.subarray(0, o)
}

export interface GifOptions {
  width: number
  height: number
  /** [r,g,b,...] real colours only; the writer adds the see-through slot itself */
  palette: Uint8Array
  /** 0 = loop forever, 1 = play once, n = n times */
  loops: number
  /**
   * A pixel that is this close (squared distance, 0..195075) to what is already on screen is left alone. Bigger numbers
   * give a much smaller file and a little more smear. 0 keeps every change.
   */
  tolerance?: number
}

interface Pending { x: number; y: number; w: number; h: number; data: Uint8Array; startCs: number; transparent: boolean }

/**
 * Feed frames in order with the time each one appears (in hundredths of a second). A frame that is identical to the one
 * on screen costs nothing: the previous one just stays longer.
 */
export class GifWriter {
  private parts: Uint8Array[] = []
  /** palette index 0 .. n-1 are colours; `clearIdx` is see-through */
  private readonly clearIdx: number
  private readonly tableBits: number
  private shown: Uint8Array | null = null
  private pending: Pending | null = null
  private readonly pal: Uint8Array
  frames = 0

  private o: GifOptions
  constructor(o: GifOptions) {
    this.o = o
    const colours = o.palette.length / 3
    // one table slot is kept for "see-through", so n colours need an (n+1)-slot table
    this.tableBits = Math.min(8, Math.max(1, Math.ceil(Math.log2(colours + 1))))
    this.clearIdx = (1 << this.tableBits) - 1
    this.pal = new Uint8Array(3 << this.tableBits)
    this.pal.set(o.palette.subarray(0, Math.min(o.palette.length, this.clearIdx * 3)))
    this.header()
  }

  private bytes(...b: number[]) { this.parts.push(Uint8Array.from(b)) }
  private u16(v: number) { return [v & 255, (v >> 8) & 255] }

  private header() {
    const { width, height, loops } = this.o
    this.parts.push(new TextEncoder().encode('GIF89a'))
    this.bytes(...this.u16(width), ...this.u16(height), 0x80 | (7 << 4) | (this.tableBits - 1), 0, 0)
    this.parts.push(this.pal)
    // Netscape extension: loop count (0 = forever). Played once = no extension at all, which is what viewers expect.
    if (loops !== 1) this.bytes(0x21, 0xff, 0x0b, ...new TextEncoder().encode('NETSCAPE2.0'), 3, 1, ...this.u16(loops <= 1 ? 0 : loops - 1), 0)
  }

  private dist(a: number, b: number) {
    const p = this.pal, dr = p[a * 3] - p[b * 3], dg = p[a * 3 + 1] - p[b * 3 + 1], db = p[a * 3 + 2] - p[b * 3 + 2]
    return dr * dr + dg * dg + db * db
  }

  /** `indices` are palette numbers (0..colours-1), width*height of them. */
  add(indices: Uint8Array, atCs: number) {
    const { width: W, height: H } = this.o
    const tol = this.o.tolerance ?? 0
    if (!this.shown) {
      this.shown = indices.slice()
      this.flushPending(atCs)
      this.pending = { x: 0, y: 0, w: W, h: H, data: indices.slice(), startCs: atCs, transparent: false }
      return
    }
    const shown = this.shown
    let x0 = W, y0 = H, x1 = -1, y1 = -1
    const same = new Uint8Array(W * H)
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x, a = shown[i], b = indices[i]
        if (a === b || (tol > 0 && this.dist(a, b) <= tol)) { same[i] = 1; continue }
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      }
    }
    if (x1 < 0) return // nothing changed: the frame on screen simply stays longer
    const w = x1 - x0 + 1, h = y1 - y0 + 1
    const data = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y + y0) * W + x + x0
        if (same[i]) data[y * w + x] = this.clearIdx
        else { data[y * w + x] = indices[i]; shown[i] = indices[i] }
      }
    }
    this.flushPending(atCs)
    this.pending = { x: x0, y: y0, w, h, data, startCs: atCs, transparent: true }
  }

  private flushPending(untilCs: number) {
    const p = this.pending
    if (!p) return
    // Viewers treat anything under 2cs as 10cs, so never go below 2.
    this.writeFrame(p, Math.max(2, untilCs - p.startCs))
    this.pending = null
  }

  private writeFrame(p: Pending, delayCs: number) {
    // graphic control: keep what is there (disposal 1), maybe see-through, delay
    this.bytes(0x21, 0xf9, 4, (1 << 2) | (p.transparent ? 1 : 0), ...this.u16(delayCs), p.transparent ? this.clearIdx : 0, 0)
    this.bytes(0x2c, ...this.u16(p.x), ...this.u16(p.y), ...this.u16(p.w), ...this.u16(p.h), 0)
    const min = Math.max(2, this.tableBits)
    this.bytes(min)
    const data = lzw(p.data, min)
    for (let i = 0; i < data.length; i += 255) { const n = Math.min(255, data.length - i); this.bytes(n); this.parts.push(data.subarray(i, i + n)) }
    this.bytes(0)
    this.frames++
  }

  /** `endCs` is when the last frame stops showing. */
  finish(endCs: number): Blob {
    this.flushPending(endCs)
    this.bytes(0x3b)
    return new Blob(this.parts as BlobPart[], { type: 'image/gif' })
  }
}
