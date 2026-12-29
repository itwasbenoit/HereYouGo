// Pure sizing math, shared by the converter and the preview shown before converting.
export interface SizeRule { /** 0..1, 1 = keep the size */ scale?: number; /** longest side in px, 0 = no cap */ maxEdge?: number }

/** The size a picture ends up at. Never larger than the original. */
export function fitSize(w: number, h: number, r: SizeRule): [number, number] {
  let k = Math.min(1, r.scale && r.scale > 0 ? r.scale : 1)
  if (r.maxEdge && r.maxEdge > 0) k = Math.min(k, r.maxEdge / Math.max(w, h))
  if (k >= 1) return [w, h]
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]
}

export const isResized = (r: SizeRule) => (!!r.scale && r.scale < 1) || !!r.maxEdge
