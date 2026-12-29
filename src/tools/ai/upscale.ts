// Making a picture bigger, the pure parts: how big, and how to cut it into pieces the model can take.
// No DOM, so it is unit-tested. The worker (upscale.worker.ts) runs the model on each piece.

/** The model makes every picture 4 times bigger. 2x is that, shrunk by half. */
export type Scale = 2 | 4
export const SCALES: Scale[] = [2, 4]
/** What it takes to hold the answer: about 4 bytes a pixel, and a browser canvas cannot be much bigger than this (iPhones). */
export const MAX_OUT_PIXELS = 16_000_000

export const outSize = (w: number, h: number, s: Scale): [number, number] => [w * s, h * s]

/** Can this picture be made `s` times bigger here? */
export const fits = (w: number, h: number, s: Scale) => w * s * (h * s) <= MAX_OUT_PIXELS

/** The biggest scale that fits, or 0 when even 2x is too much. */
export function bestScale(w: number, h: number): Scale | 0 {
  return fits(w, h, 4) ? 4 : fits(w, h, 2) ? 2 : 0
}

export interface Tile {
  /** the piece to feed the model, with some context around it */
  sx: number; sy: number; sw: number; sh: number
  /** where its useful middle starts inside that piece, and how big it is (source pixels) */
  ix: number; iy: number; iw: number; ih: number
}

/**
 * Cut a w x h picture into pieces of at most `side` pixels with `pad` pixels of extra context on every inner edge.
 * Only the middle of each piece is kept, so the seams do not show.
 */
export function planTiles(w: number, h: number, side = 128, pad = 10): Tile[] {
  const inner = side - 2 * pad
  const tiles: Tile[] = []
  for (let y = 0; y < h; y += inner) {
    for (let x = 0; x < w; x += inner) {
      const iw = Math.min(inner, w - x), ih = Math.min(inner, h - y)
      const sx = Math.max(0, x - pad), sy = Math.max(0, y - pad)
      const ex = Math.min(w, x + iw + pad), ey = Math.min(h, y + ih + pad)
      tiles.push({ sx, sy, sw: ex - sx, sh: ey - sy, ix: x - sx, iy: y - sy, iw, ih })
    }
  }
  return tiles
}

/** Planar RGB floats 0..1 from the pixels of a piece (see-through pixels are read as they are: alpha is handled apart). */
export function pieceToInput(rgba: ArrayLike<number>, w: number, h: number): Float32Array {
  const n = w * h
  const out = new Float32Array(3 * n)
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = rgba[i * 4 + c] / 255
  return out
}

/**
 * Copy the useful middle of one answered piece (planar floats, `ow` x `oh`, 4x the piece) into the output pixels.
 * `shrink` 1 keeps it at 4x, 2 averages 2 x 2 blocks so it lands at 2x. The output alpha is set to 255 here.
 */
export function placePiece(out: Uint8ClampedArray, outW: number, t: Tile, planar: ArrayLike<number>, ow: number, oh: number, shrink: 1 | 2) {
  const k = 4 / shrink // output pixels per source pixel
  const px = ow * oh
  const x0 = t.sx + t.ix, y0 = t.sy + t.iy
  for (let y = 0; y < t.ih * k; y++) {
    for (let x = 0; x < t.iw * k; x++) {
      const di = ((y0 * k + y) * outW + x0 * k + x) * 4
      for (let c = 0; c < 3; c++) {
        let v = 0
        for (let dy = 0; dy < shrink; dy++) for (let dx = 0; dx < shrink; dx++) v += planar[c * px + ((t.iy * 4 + y * shrink + dy) * ow) + t.ix * 4 + x * shrink + dx]
        out[di + c] = Math.round((v / (shrink * shrink)) * 255) // Uint8ClampedArray clamps 0..255
      }
      out[di + 3] = 255
    }
  }
}
