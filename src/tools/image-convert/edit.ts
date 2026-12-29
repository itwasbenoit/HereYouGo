// Edits that change WHICH pixels are kept: turn the picture, then cut a piece out of it. Pure math, shared by the
// converter (in the worker) and the crop screen.
export type Turn = 0 | 90 | 180 | 270
/** A piece of the (already turned) picture, as fractions 0..1 of its width and height. */
export interface Crop { x: number; y: number; w: number; h: number }
export interface Edit { rotate: Turn; crop?: Crop }

export const turnedSize = (w: number, h: number, t: Turn): [number, number] => (t === 90 || t === 270 ? [h, w] : [w, h])
export const addTurn = (t: Turn, by: 90 | -90): Turn => (((t + by + 360) % 360) as Turn)

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** The crop in whole pixels of a picture that is w by h. Always at least 1px and always inside the picture. */
export function cropRect(w: number, h: number, c: Crop) {
  const x = Math.min(w - 1, Math.round(clamp01(c.x) * w)), y = Math.min(h - 1, Math.round(clamp01(c.y) * h))
  return { x, y, w: Math.max(1, Math.min(w - x, Math.round(c.w * w))), h: Math.max(1, Math.min(h - y, Math.round(c.h * h))) }
}

export const isFullCrop = (c?: Crop) => !c || (c.x <= 0.0005 && c.y <= 0.0005 && c.w >= 0.999 && c.h >= 0.999)
export const isEdited = (e?: Edit) => !!e && (e.rotate !== 0 || !isFullCrop(e.crop))

/** What the picture measures after turning and cropping. */
export function editedSize(w: number, h: number, e?: Edit): [number, number] {
  if (!e) return [w, h]
  const [tw, th] = turnedSize(w, h, e.rotate)
  if (isFullCrop(e.crop)) return [tw, th]
  const r = cropRect(tw, th, e.crop!)
  return [r.w, r.h]
}

/** Where a crop ends up when the picture is turned a quarter turn (clockwise = 90, counter-clockwise = -90). */
export function turnCrop(c: Crop, by: 90 | -90): Crop {
  return by === 90 ? { x: 1 - c.y - c.h, y: c.x, w: c.h, h: c.w } : { x: c.y, y: 1 - c.x - c.w, w: c.h, h: c.w }
}
