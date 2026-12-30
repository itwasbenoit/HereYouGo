// Pixel work done before tracing. Pure functions over RGBA arrays, so they run in the worker, in tests and in the benchmark.
//   - alpha: the tracer treats half see-through edge pixels as dark shapes (a black halo), so see-through is all or nothing.
//   - palette: k-means colours, then every pixel snaps to its nearest. JPEG noise and soft edges stop making shapes of their own.
//   - black and white: grey levels, a threshold that fits the picture, and 2-3x upscaling so thin lines keep their position.

/**
 * See-through is all or nothing. The cut is at 70%, a little above half: soft drop shadows, which are black at 30 to 65%,
 * go (a shadow turned into a solid black shape ruins a logo), and the edge of a shape moves by under a pixel.
 */
export function hardenAlpha(d: Uint8ClampedArray | Uint8Array): void {
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] < 176 ? 0 : 255
}

/** Grey level 0..255 of every pixel, see-through counted as white. */
export function greyOf(d: Uint8ClampedArray | Uint8Array, w: number, h: number): Float32Array {
  const g = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const a = d[i * 4 + 3] / 255
    g[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) * a + 255 * (1 - a)
  }
  return g
}

/** The grey level that best splits dark from light (Otsu). */
export function otsu(g: Float32Array): number {
  const hist = new Float64Array(256)
  for (let i = 0; i < g.length; i++) hist[Math.max(0, Math.min(255, Math.round(g[i])))]++
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let wb = 0, sb = 0, best = -1, t = 128
  for (let i = 0; i < 256; i++) {
    wb += hist[i]
    if (!wb) continue
    const wf = g.length - wb
    if (!wf) break
    sb += i * hist[i]
    const mb = sb / wb, mf = (sum - sb) / wf, v = wb * wf * (mb - mf) ** 2
    if (v > best) { best = v; t = i }
  }
  return t
}

/**
 * Is the light uneven (a phone photo of a page, a shadow)? One threshold fails there. Looks at the paper level (a high
 * percentile) in a 6x6 grid of blocks: if the brightest and dimmest differ a lot, it is uneven.
 */
export function unevenLight(g: Float32Array, w: number, h: number): boolean {
  const N = 6, levels: number[] = []
  for (let by = 0; by < N; by++) for (let bx = 0; bx < N; bx++) {
    const vals: number[] = []
    const x0 = Math.floor((bx * w) / N), x1 = Math.floor(((bx + 1) * w) / N), y0 = Math.floor((by * h) / N), y1 = Math.floor(((by + 1) * h) / N)
    const stepX = Math.max(1, Math.floor((x1 - x0) / 24)), stepY = Math.max(1, Math.floor((y1 - y0) / 24))
    for (let y = y0; y < y1; y += stepY) for (let x = x0; x < x1; x += stepX) vals.push(g[y * w + x])
    if (!vals.length) continue
    vals.sort((a, b) => a - b)
    levels.push(vals[Math.floor(vals.length * 0.9)])
  }
  if (levels.length < 4) return false
  levels.sort((a, b) => a - b)
  return levels[levels.length - 2] - levels[1] > 55 // second-brightest vs second-dimmest block: ignores one odd corner
}

/** Bilinear upscale of a grey picture. Thresholding the bigger picture puts edges between the old pixels. */
export function upscaleGrey(g: Float32Array, w: number, h: number, k: number): { g: Float32Array; w: number; h: number } {
  if (k === 1) return { g, w, h }
  const W = w * k, H = h * k, o = new Float32Array(W * H)
  for (let y = 0; y < H; y++) {
    const fy = Math.min(h - 1, Math.max(0, (y + 0.5) / k - 0.5)), y0 = Math.floor(fy), y1 = Math.min(h - 1, y0 + 1), ty = fy - y0
    for (let x = 0; x < W; x++) {
      const fx = Math.min(w - 1, Math.max(0, (x + 0.5) / k - 0.5)), x0 = Math.floor(fx), x1 = Math.min(w - 1, x0 + 1), tx = fx - x0
      o[y * W + x] = (g[y0 * w + x0] * (1 - tx) + g[y0 * w + x1] * tx) * (1 - ty) + (g[y1 * w + x0] * (1 - tx) + g[y1 * w + x1] * tx) * ty
    }
  }
  return { g: o, w: W, h: H }
}

/** Grey picture as RGBA: black and white at a threshold, or the grey levels themselves (for the tracer's own adaptive threshold). */
export function greyToRgba(g: Float32Array, threshold: number | null): Uint8Array {
  const r = new Uint8Array(g.length * 4)
  for (let i = 0; i < g.length; i++) {
    const v = threshold === null ? Math.round(g[i]) : g[i] < threshold ? 0 : 255
    r[i * 4] = r[i * 4 + 1] = r[i * 4 + 2] = v
    r[i * 4 + 3] = 255
  }
  return r
}

/**
 * Pixels from flat areas only: every neighbour within a small colour step. Edges (anti-aliasing) and JPEG ringing are left
 * out, so the palette is the colours the artist used, not the blends between them.
 */
function flatSample(d: Uint8ClampedArray | Uint8Array, w: number, h: number, step: number): number[][] {
  const pts: number[][] = [], n = w * h
  const diff = (a: number, b: number) => Math.abs(d[a] - d[b]) + Math.abs(d[a + 1] - d[b + 1]) + Math.abs(d[a + 2] - d[b + 2])
  for (let i = 0; i < n; i += step) {
    const x = i % w, y = (i / w) | 0, p = i * 4
    if (d[p + 3] === 0 || x === 0 || y === 0 || x === w - 1 || y === h - 1) continue
    if (diff(p, p - 4) < 24 && diff(p, p + 4) < 24 && diff(p, p - w * 4) < 24 && diff(p, p + w * 4) < 24) pts.push([d[p], d[p + 1], d[p + 2]])
  }
  return pts
}

/** k colours that stand for the picture: median-cut to start, then a few k-means rounds on a sample. */
export function paletteOf(d: Uint8ClampedArray | Uint8Array, w: number, h: number, k: number): number[][] {
  const n = w * h, step = Math.max(1, Math.floor(n / 40000))
  let pts = flatSample(d, w, h, step)
  if (pts.length < 200) { // a photo or a gradient has no flat areas: use everything
    pts = []
    for (let i = 0; i < n; i += step) if (d[i * 4 + 3] > 0) pts.push([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]])
  }
  if (!pts.length) return []
  const boxes: number[][][] = [pts]
  while (boxes.length < k) {
    let bi = -1, best = 0, ch = 0
    boxes.forEach((b, i) => {
      if (b.length < 2) return
      for (let c = 0; c < 3; c++) {
        let lo = 255, hi = 0
        for (const p of b) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c] }
        const range = (hi - lo) * Math.sqrt(b.length)
        if (range > best) { best = range; bi = i; ch = c }
      }
    })
    if (bi < 0) break
    const b = boxes[bi].sort((a, c) => a[ch] - c[ch]), m = b.length >> 1
    boxes.splice(bi, 1, b.slice(0, m), b.slice(m))
  }
  let pal = boxes.map((b) => [0, 1, 2].map((c) => b.reduce((s, p) => s + p[c], 0) / b.length))
  for (let it = 0; it < 8; it++) {
    const sum = pal.map(() => [0, 0, 0, 0])
    for (const p of pts) {
      let bi = 0, bd = Infinity
      for (let j = 0; j < pal.length; j++) { const q = pal[j], dd = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (dd < bd) { bd = dd; bi = j } }
      const s = sum[bi]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++
    }
    pal = pal.map((q, j) => (sum[j][3] ? [sum[j][0] / sum[j][3], sum[j][1] / sum[j][3], sum[j][2] / sum[j][3]] : q))
  }
  return pal.map((p) => p.map(Math.round))
}

/** Replace every pixel with the nearest palette colour (see-through stays). */
export function snapToPalette(d: Uint8ClampedArray | Uint8Array, w: number, h: number, pal: number[][]): Uint8Array {
  const out = new Uint8Array(d.length), seen = new Map<number, number>()
  for (let i = 0; i < w * h; i++) {
    if (d[i * 4 + 3] === 0) continue
    const key = (d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2]
    let bi = seen.get(key)
    if (bi === undefined) {
      let bd = Infinity
      bi = 0
      for (let j = 0; j < pal.length; j++) { const q = pal[j], dd = (d[i * 4] - q[0]) ** 2 + (d[i * 4 + 1] - q[1]) ** 2 + (d[i * 4 + 2] - q[2]) ** 2; if (dd < bd) { bd = dd; bi = j } }
      seen.set(key, bi)
    }
    const q = pal[bi]
    out[i * 4] = q[0]; out[i * 4 + 1] = q[1]; out[i * 4 + 2] = q[2]; out[i * 4 + 3] = 255
  }
  return out
}
