// A picture to look at BEFORE converting. Native decode first (instant, free); only HEIC that the
// browser cannot show goes through the same WASM decoder the conversion uses.
import type { ConvertPool } from '../tools/image-convert/runner.ts'

export interface Preview { url: string; width: number; height: number }

export async function makePreview(file: File, isHeic: boolean, transparent: boolean, pool: ConvertPool, edge = 1400): Promise<Preview | null> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const k = Math.min(1, edge / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k))
    const c = new OffscreenCanvas(w, h)
    c.getContext('2d')!.drawImage(bmp, 0, 0, w, h)
    const dims = { width: bmp.width, height: bmp.height }
    bmp.close()
    // PNG keeps see-through pictures see-through; photos are much lighter as JPEG
    const blob = await c.convertToBlob(transparent ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.86 })
    return { url: URL.createObjectURL(blob), ...dims }
  } catch {
    if (!isHeic) return null
    try {
      const r = await pool.run(file, { to: 'jpeg', quality: 0.82, background: '#ffffff', maxEdge: edge })
      return { url: URL.createObjectURL(r.blob), width: r.srcWidth, height: r.srcHeight }
    } catch { return null }
  }
}
