// Colour reduction for GIF: a palette made from many frames at once (so it does not flicker), and fast
// nearest-colour lookup. Pure: no DOM, runs in tests and in the worker.
//
// Colours are counted at 6 bits per channel (262,144 buckets): fine enough that smooth gradients do not
// band, small enough that counting and lookup tables stay cheap.

const BITS = 6, SHIFT = 8 - BITS, N = 1 << (BITS * 3)
const key = (r: number, g: number, b: number) => ((r >> SHIFT) << (BITS * 2)) | ((g >> SHIFT) << BITS) | (b >> SHIFT)
/** the middle of a bucket, back in 0..255 */
const mid = (k: number): [number, number, number] => {
  const m = (1 << BITS) - 1, h = (1 << SHIFT) / 2
  return [(((k >> (BITS * 2)) & m) << SHIFT) + h, (((k >> BITS) & m) << SHIFT) + h, ((k & m) << SHIFT) + h]
}

/** How often each colour occurs, over as many frames as you feed it. */
export class Histogram {
  readonly counts = new Uint32Array(N)
  /** Count every `step`-th pixel. Transparent pixels (alpha < 128) are ignored. */
  add(rgba: Uint8ClampedArray | Uint8Array, step = 1) {
    for (let i = 0; i < rgba.length; i += 4 * step) if (rgba[i + 3] >= 128) this.counts[key(rgba[i], rgba[i + 1], rgba[i + 2])]++
  }
}

interface Box { keys: number[]; pop: number; lo: [number, number, number]; hi: [number, number, number] }

function boxOf(keys: number[], counts: Uint32Array): Box {
  const lo: [number, number, number] = [255, 255, 255], hi: [number, number, number] = [0, 0, 0]
  let pop = 0
  for (const k of keys) {
    const c = mid(k); pop += counts[k]
    for (let i = 0; i < 3; i++) { if (c[i] < lo[i]) lo[i] = c[i]; if (c[i] > hi[i]) hi[i] = c[i] }
  }
  return { keys, pop, lo, hi }
}

/**
 * A palette of up to `size` colours as [r,g,b,...]. Median cut on the histogram (split the busiest, widest box at its
 * weighted middle), then a few rounds of nudging each colour to the average of the pixels it stands for.
 * Fewer colours than asked for come back when the picture simply has fewer.
 */
export function buildPalette(hist: Histogram, size: number): Uint8Array {
  const counts = hist.counts
  const keys: number[] = []
  for (let k = 0; k < N; k++) if (counts[k]) keys.push(k)
  if (!keys.length) return new Uint8Array(3) // all black
  const boxes: Box[] = [boxOf(keys, counts)]
  // Splitting what people see most, and what spans the most colour, keeps gradients smooth and faces right.
  const score = (b: Box) => (b.keys.length < 2 ? -1 : b.pop * Math.sqrt(Math.max(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) + 1))
  while (boxes.length < size) {
    let bi = -1, best = 0
    for (let i = 0; i < boxes.length; i++) { const s = score(boxes[i]); if (s > best) { best = s; bi = i } }
    if (bi < 0) break
    const b = boxes[bi]
    // weight the axes a little like the eye does: green matters most, blue least
    const span = [(b.hi[0] - b.lo[0]) * 0.8, (b.hi[1] - b.lo[1]) * 1.0, (b.hi[2] - b.lo[2]) * 0.6]
    const axis = span[1] >= span[0] && span[1] >= span[2] ? 1 : span[0] >= span[2] ? 0 : 2
    const v = (k: number) => mid(k)[axis]
    const sorted = b.keys.slice().sort((x, y) => v(x) - v(y))
    let acc = 0, cut = 1
    for (let i = 0; i < sorted.length - 1; i++) { acc += counts[sorted[i]]; cut = i + 1; if (acc * 2 >= b.pop) break }
    boxes.splice(bi, 1, boxOf(sorted.slice(0, cut), counts), boxOf(sorted.slice(cut), counts))
  }
  const pal = boxes.map((b) => meanOf(b.keys, counts))
  refine(pal, keys, counts)
  const out = new Uint8Array(pal.length * 3)
  pal.forEach((c, i) => { out[i * 3] = Math.round(c[0]); out[i * 3 + 1] = Math.round(c[1]); out[i * 3 + 2] = Math.round(c[2]) })
  return out
}

function meanOf(ks: number[], counts: Uint32Array): [number, number, number] {
  let r = 0, g = 0, b = 0, n = 0
  for (const k of ks) { const c = mid(k), w = counts[k]; r += c[0] * w; g += c[1] * w; b += c[2] * w; n += w }
  return [r / n, g / n, b / n]
}

/** A few k-means rounds over the buckets (cheap: buckets, not pixels). */
function refine(pal: [number, number, number][], keys: number[], counts: Uint32Array, rounds = 3) {
  if (pal.length < 2) return
  // Very noisy video can have 100k+ buckets; looking at the commonest ones is plenty to place the colours.
  const use = keys.length > 40000 ? keys.slice().sort((a, b) => counts[b] - counts[a]).slice(0, 40000) : keys
  const sum = new Float64Array(pal.length * 4)
  for (let it = 0; it < rounds; it++) {
    sum.fill(0)
    for (const k of use) {
      const c = mid(k)
      let best = 0, bd = Infinity
      for (let i = 0; i < pal.length; i++) {
        const p = pal[i], dr = p[0] - c[0], dg = p[1] - c[1], db = p[2] - c[2]
        const d = dr * dr * 0.6 + dg * dg + db * db * 0.4
        if (d < bd) { bd = d; best = i }
      }
      const w = counts[k]
      sum[best * 4] += c[0] * w; sum[best * 4 + 1] += c[1] * w; sum[best * 4 + 2] += c[2] * w; sum[best * 4 + 3] += w
    }
    for (let i = 0; i < pal.length; i++) if (sum[i * 4 + 3] > 0) pal[i] = [sum[i * 4] / sum[i * 4 + 3], sum[i * 4 + 1] / sum[i * 4 + 3], sum[i * 4 + 2] / sum[i * 4 + 3]]
  }
}

// 4x4 ordered ("Bayer") dither: the same pattern on every frame, so still areas stay identical from frame to frame
// and the GIF can leave them out. Values are -0.5..0.5 of one step.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5)

/** Maps pixels to palette entries. Remembers answers, so a whole video costs little more than one frame. */
export class Mapper {
  private lut = new Int16Array(N).fill(-1)
  /** how far (in 0..255 of one channel) the dither may push a colour */
  readonly amp: number
  readonly palette: Uint8Array
  readonly count: number
  constructor(palette: Uint8Array, dither: boolean) {
    this.palette = palette
    const count = (this.count = palette.length / 3)
    // The fewer the colours, the farther apart they sit, so the more the dither has to move a colour to bridge them.
    this.amp = dither ? Math.min(48, 255 / Math.cbrt(Math.max(count, 2)) * 0.2) : 0
  }

  nearest(r: number, g: number, b: number): number {
    const k = key(r, g, b)
    const hit = this.lut[k]
    if (hit >= 0) return hit
    const c = mid(k), p = this.palette
    let best = 0, bd = Infinity
    for (let i = 0; i < this.count; i++) {
      const dr = p[i * 3] - c[0], dg = p[i * 3 + 1] - c[1], db = p[i * 3 + 2] - c[2]
      const d = dr * dr * 0.6 + dg * dg + db * db * 0.4
      if (d < bd) { bd = d; best = i }
    }
    return (this.lut[k] = best)
  }

  /** Fill `out` (w*h) with palette indices. */
  map(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, out: Uint8Array) {
    const amp = this.amp
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4
        let r = rgba[i], g = rgba[i + 1], b = rgba[i + 2]
        if (amp) {
          const o = BAYER[(y & 3) * 4 + (x & 3)] * 2 * amp
          r = r + o; g = g + o; b = b + o
          r = r < 0 ? 0 : r > 255 ? 255 : r; g = g < 0 ? 0 : g > 255 ? 255 : g; b = b < 0 ? 0 : b > 255 ? 255 : b
        }
        out[y * w + x] = this.nearest(r | 0, g | 0, b | 0)
      }
    }
  }
}
