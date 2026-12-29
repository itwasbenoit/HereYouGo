// Pure sizing math, shared by the converter and the preview shown before converting.
export interface SizeRule { /** 1 = keep the size; below 1 shrinks; above 1 asks for AI to make it bigger */ scale?: number; /** longest side in px, 0 = no cap */ maxEdge?: number }

/** What the rule asks, as a share of the picture: 0.5 half, 1 the same, 2 twice as big. */
export function ratioOf(w: number, h: number, r: SizeRule): number {
  let k = r.scale && r.scale > 0 ? r.scale : 1
  if (r.maxEdge && r.maxEdge > 0) k = Math.min(k, r.maxEdge / Math.max(w, h))
  return k
}

/** The size a picture ends up at. The converter never makes a picture bigger itself (`grow` is for showing what AI will make). */
export function fitSize(w: number, h: number, r: SizeRule, grow = false): [number, number] {
  const k = ratioOf(w, h, r)
  if (k === 1 || (k > 1 && !grow)) return [w, h]
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]
}

/** How much AI has to make it bigger: 1 (not at all), 2 or 4. The model does 4x; 2x is that, halved. In between, the next one up is shrunk back down. */
export const enlargeFactor = (w: number, h: number, r: SizeRule): 1 | 2 | 4 => { const k = ratioOf(w, h, r); return k <= 1 ? 1 : k <= 2 ? 2 : 4 }

export const isResized = (r: SizeRule) => (!!r.scale && r.scale !== 1) || !!r.maxEdge

/**
 * The Size slider's track: 10% to Original takes most of it, Original to 4x the rest, so both ends have room for their
 * labels. The track runs 0 to TRACK_MAX; these two turn a size into a place on it and back.
 */
export const TRACK_MAX = 1.6
export const scaleToTrack = (s: number) => (s <= 1 ? (s - 0.1) / 0.9 : 1 + ((s - 1) / 3) * 0.6)
export const trackToScale = (u: number) => (u <= 1 ? 0.1 + u * 0.9 : 1 + ((u - 1) / 0.6) * 3)
