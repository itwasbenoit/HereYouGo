// The geometry of the crop box, in picture pixels. Pure, so it can be tested without a screen.
export interface Box { x: number; y: number; w: number; h: number }
export type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export const moveBox = (b: Box, dx: number, dy: number, W: number, H: number): Box => ({ ...b, x: clamp(b.x + dx, 0, W - b.w), y: clamp(b.y + dy, 0, H - b.h) })

/** Where a handle's own edge sits, so a drag keeps the distance between finger and edge. */
export function handleOffset(b: Box, h: Handle, px: number, py: number): [number, number] {
  const ex = h.includes('w') ? b.x : h.includes('e') ? b.x + b.w : px
  const ey = h.includes('n') ? b.y : h.includes('s') ? b.y + b.h : py
  return [ex - px, ey - py]
}

/** Drag a handle to (px, py). The opposite side stays put. `ratio` is width / height, or null for free. */
export function resizeBox(start: Box, handle: Exclude<Handle, 'move'>, px: number, py: number, W: number, H: number, ratio: number | null, min = 16): Box {
  const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0
  const sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0
  const ax = sx > 0 ? start.x : start.x + start.w, ay = sy > 0 ? start.y : start.y + start.h
  const maxW = sx > 0 ? W - ax : ax, maxH = sy > 0 ? H - ay : ay
  const lo = Math.min(min, W, H)
  let w = sx ? clamp(sx > 0 ? px - ax : ax - px, lo, maxW) : start.w
  let h = sy ? clamp(sy > 0 ? py - ay : ay - py, lo, maxH) : start.h

  if (ratio) {
    if (sx && sy) { w = Math.min(w, h * ratio); h = w / ratio }
    else if (sx) { h = w / ratio; if (h > H) { h = H; w = h * ratio } }
    else { w = h * ratio; if (w > W) { w = W; h = w / ratio } }
  }
  let x = sx > 0 ? ax : sx < 0 ? ax - w : start.x
  let y = sy > 0 ? ay : sy < 0 ? ay - h : start.y
  // The side that was not dragged stays centred on where it was.
  if (!sx) x = clamp(start.x + start.w / 2 - w / 2, 0, W - w)
  if (!sy) y = clamp(start.y + start.h / 2 - h / 2, 0, H - h)
  return { x, y, w, h }
}

/** The biggest box with this ratio that fits inside `b`, centred. */
export function fitRatio(b: Box, ratio: number): Box {
  let w = b.w, h = b.h
  if (w / h > ratio) w = h * ratio; else h = w / ratio
  return { x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h }
}

/** Grow or shrink around the centre, keeping the shape. */
export function scaleBox(b: Box, k: number, W: number, H: number, min = 16): Box {
  const kk = clamp(k, Math.min(1, min / Math.min(b.w, b.h)), Math.min(W / b.w, H / b.h))
  const w = b.w * kk, h = b.h * kk
  return { x: clamp(b.x + b.w / 2 - w / 2, 0, W - w), y: clamp(b.y + b.h / 2 - h / 2, 0, H - h), w, h }
}
