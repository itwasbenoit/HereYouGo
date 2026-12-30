import { t } from '../../i18n/index.ts'
// Putting a cutout on a new background. Main thread (uses the canvas). Used for the live picture and for the saved file,
// so what you see is what you get.

export type Background =
  | { kind: 'clear' }
  | { kind: 'colour'; colour: string }
  /** the original picture, softened. `amount` 0..1 */
  | { kind: 'blur'; amount: number }

/** Soften by shrinking and stretching back (works in every browser; `ctx.filter` does not exist in Safari). */
function blurred(src: CanvasImageSource, w: number, h: number, amount: number): OffscreenCanvas {
  const out = new OffscreenCanvas(w, h)
  const ctx = out.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  let cur: CanvasImageSource = src
  // each step halves; 2 to 6 halvings, then one stretch back up
  const steps = 2 + Math.round(amount * 4)
  let cw = w, ch = h
  for (let i = 0; i < steps; i++) {
    cw = Math.max(2, Math.round(cw / 2)); ch = Math.max(2, Math.round(ch / 2))
    const next = new OffscreenCanvas(cw, ch)
    const c = next.getContext('2d')!
    c.imageSmoothingQuality = 'high'
    c.drawImage(cur, 0, 0, cw, ch)
    cur = next
  }
  ctx.drawImage(cur, 0, 0, w, h)
  return out
}

/** The original with the subject taken out (and a little around it), so blurring does not smear the subject into the background. */
function withoutSubject(original: CanvasImageSource, cut: ImageBitmap, w: number, h: number): OffscreenCanvas {
  const out = new OffscreenCanvas(w, h)
  const ctx = out.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(original, 0, 0, w, h)
  ctx.globalCompositeOperation = 'destination-out'
  // draw the cutout around itself a few times: a ring of "removed" a few pixels wide
  const r = Math.max(2, Math.round(Math.max(w, h) / 200))
  for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r], [2 * r, 0], [-2 * r, 0], [0, 2 * r], [0, -2 * r]]) ctx.drawImage(cut, dx, dy, w, h)
  return out
}

/** Draw the cutout (and the original, for blur) at w x h on a new canvas with the chosen background. */
export function compose(cut: ImageBitmap, original: ImageBitmap | null, bg: Background, w: number, h: number): OffscreenCanvas {
  const out = new OffscreenCanvas(w, h)
  const ctx = out.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  if (bg.kind === 'colour') { ctx.fillStyle = bg.colour; ctx.fillRect(0, 0, w, h) }
  else if (bg.kind === 'blur' && original) {
    // The whole picture blurred fills any gap; on top, the blurred picture WITHOUT the subject (the transparent hole
    // makes the blur average only real background), so the subject's colours do not glow around its edge.
    ctx.drawImage(blurred(original, w, h, bg.amount), 0, 0)
    ctx.drawImage(blurred(withoutSubject(original, cut, w, h), w, h, bg.amount), 0, 0)
  }
  ctx.drawImage(cut, 0, 0, w, h)
  return out
}

export type Out = 'png' | 'jpeg' | 'webp'
const MIME: Record<Out, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }

/** Save a canvas as a file. Safari quietly makes a PNG when it cannot make a WebP: that is an error, not a mislabeled file. */
export async function encode(c: OffscreenCanvas, to: Out, quality: number): Promise<Blob> {
  const blob = await c.convertToBlob({ type: MIME[to], quality })
  if (blob.type !== MIME[to]) throw new Error(t("Your browser can't make {format} files. Pick another format.", { format: to === 'webp' ? 'WebP' : 'JPG' }))
  return blob
}

/** photo.heic + "cutout" + "png" -> photo-cutout.png */
export function resultName(original: string, suffix: string, to: Out): string {
  const base = original.replace(/\.[^./\\]+$/, '') || 'picture'
  return `${base}-${suffix}.${to === 'jpeg' ? 'jpg' : to}`
}
