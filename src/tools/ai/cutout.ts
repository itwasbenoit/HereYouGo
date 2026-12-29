// Background removal, the pure parts: what goes into the model and how its answer becomes see-through pixels.
// No DOM, so it is unit-tested. The worker (cutout.worker.ts) does the drawing and runs the model.

/** BiRefNet-lite runs at 512 x 512 (the 1024 builds run out of memory in a browser). */
export const MODEL_SIDE = 512
/** The longest side we make a cutout at. Bigger pictures are shrunk first (a phone photo is about 4000). */
export const MAX_CUTOUT_EDGE = 4096

const MEAN = [0.485, 0.456, 0.406]
const STD = [0.229, 0.224, 0.225]

/** Shrink to fit, never grow. */
export function fitEdge(w: number, h: number, edge = MAX_CUTOUT_EDGE): [number, number] {
  const k = Math.min(1, edge / Math.max(w, h))
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]
}

/** RGBA pixels (already drawn at MODEL_SIDE x MODEL_SIDE) -> the model's input: planar RGB, ImageNet-normalised. */
export function toInput(rgba: ArrayLike<number>, side = MODEL_SIDE): Float32Array {
  const n = side * side
  const out = new Float32Array(3 * n)
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3] / 255
    for (let c = 0; c < 3; c++) {
      // see-through pixels count as white, so a PNG logo is judged on what is visible
      const v = (rgba[i * 4 + c] / 255) * a + (1 - a)
      out[c * n + i] = (v - MEAN[c]) / STD[c]
    }
  }
  return out
}

/** The model's raw numbers (logits) -> 0..255 how much of each pixel is the subject. */
export function toAlpha(logits: ArrayLike<number>): Uint8ClampedArray {
  const out = new Uint8ClampedArray(logits.length)
  for (let i = 0; i < logits.length; i++) out[i] = Math.round(255 / (1 + Math.exp(-logits[i])))
  return out
}

/**
 * Soften the cut a little where the model is unsure and keep solid areas fully solid: values under `lo` go to 0, over `hi`
 * to 255, and the edge between is stretched. This removes the faint haze the model leaves in empty areas.
 */
export function tidy(alpha: Uint8ClampedArray, lo = 8, hi = 247): Uint8ClampedArray {
  const k = 255 / (hi - lo)
  for (let i = 0; i < alpha.length; i++) alpha[i] = Math.round((alpha[i] - lo) * k)
  return alpha
}

/** Put the mask in the picture's own alpha channel (multiplying, so a picture that was already see-through stays so). */
export function applyAlpha(rgba: Uint8ClampedArray, mask: ArrayLike<number>) {
  for (let i = 0; i < mask.length; i++) rgba[i * 4 + 3] = Math.round((rgba[i * 4 + 3] * mask[i]) / 255)
}
