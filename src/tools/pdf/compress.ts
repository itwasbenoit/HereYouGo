// Make a PDF smaller by squeezing the pictures inside it. Text, fonts and drawings are left alone, so the PDF stays
// sharp and searchable. Pictures that would not get smaller are kept as they are.
import { decodePDFRawStream, PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef } from 'pdf-lib'
import { loadPdf } from './ops.ts'

export interface Squeeze { /** JPEG quality, 0..1 */ jpeg: number; /** longest edge in pixels, 0 = keep */ maxEdge: number }

/** The slider is one number (1 = leave pictures alone). It sets both how hard JPEG is squeezed and how big pictures may stay. */
export function squeezeFor(quality: number): Squeeze | null {
  if (quality >= 0.99) return null
  return { jpeg: Math.min(0.92, Math.max(0.35, quality)), maxEdge: quality >= 0.9 ? 0 : Math.round(800 + ((quality - 0.1) / 0.8) * 2200) }
}

const N = (s: string) => PDFName.of(s)
const num = (d: PDFDict, k: string) => (d.lookup(N(k)) instanceof PDFNumber ? (d.lookup(N(k)) as PDFNumber).asNumber() : undefined)
const filterOf = (d: PDFDict): string | undefined => {
  const f = d.lookup(N('Filter'))
  if (f instanceof PDFName) return f.asString()
  if (f instanceof PDFArray && f.size() === 1 && f.lookup(0) instanceof PDFName) return (f.lookup(0) as PDFName).asString()
  return undefined
}
const colorOf = (d: PDFDict) => { const c = d.lookup(N('ColorSpace')); return c instanceof PDFName ? c.asString() : undefined }

async function toBitmapSource(kind: 'jpeg' | 'flate', raw: PDFRawStream, w: number, h: number): Promise<ImageBitmap | undefined> {
  if (kind === 'jpeg') return createImageBitmap(new Blob([raw.contents as BlobPart], { type: 'image/jpeg' }))
  const comps = colorOf(raw.dict) === '/DeviceGray' ? 1 : 3
  const px = decodePDFRawStream(raw).decode()
  if (px.length !== w * h * comps) return undefined
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let i = 0, j = 0; i < w * h; i++) {
    if (comps === 1) { rgba[j++] = px[i]; rgba[j++] = px[i]; rgba[j++] = px[i] } else { rgba[j++] = px[i * 3]; rgba[j++] = px[i * 3 + 1]; rgba[j++] = px[i * 3 + 2] }
    rgba[j++] = 255
  }
  return createImageBitmap(new ImageData(rgba, w, h))
}

export interface Shrunk { bytes: Uint8Array; pictures: number }

/** `quality` 1 only tidies the file; lower squeezes the pictures. Resolves with the new bytes (never bigger than a plain re-save). */
export async function shrinkPdf(bytes: Uint8Array, quality: number, onProgress?: (done: number, total: number) => void, cancelled?: () => boolean): Promise<Shrunk> {
  const doc = await loadPdf(bytes)
  const squeeze = squeezeFor(quality)
  let pictures = 0
  if (squeeze) {
    const ctx = doc.context
    const todo: [PDFRef, PDFRawStream][] = []
    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      if (obj instanceof PDFRawStream && obj.dict.lookup(N('Subtype')) === N('Image')) todo.push([ref, obj])
    }
    let done = 0
    for (const [ref, raw] of todo) {
      if (cancelled?.()) break
      onProgress?.(done++, todo.length)
      const d = raw.dict
      const w = num(d, 'Width'), h = num(d, 'Height')
      const filter = filterOf(d)
      const kind = filter === '/DCTDecode' ? 'jpeg' : filter === '/FlateDecode' && num(d, 'BitsPerComponent') === 8 && ['/DeviceRGB', '/DeviceGray'].includes(colorOf(d) ?? '') && !d.has(N('Decode')) ? 'flate' : undefined
      // Stencils, colour-key masks and unusual colour spaces are left exactly as they are.
      if (!kind || !w || !h || d.has(N('Mask')) || d.lookup(N('ImageMask')) === ctx.obj(true)) continue
      if (kind === 'flate' && w * h < 150_000) continue // small drawings and logos: JPEG would only smudge them
      try {
        const bmp = await toBitmapSource(kind, raw, w, h)
        if (!bmp) continue
        const s = squeeze.maxEdge > 0 ? Math.min(1, squeeze.maxEdge / Math.max(w, h)) : 1
        const nw = Math.max(1, Math.round(w * s)), nh = Math.max(1, Math.round(h * s))
        const canvas = new OffscreenCanvas(nw, nh)
        const c = canvas.getContext('2d')!
        c.fillStyle = '#fff'; c.fillRect(0, 0, nw, nh); c.drawImage(bmp, 0, 0, nw, nh); bmp.close()
        const out = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: squeeze.jpeg })).arrayBuffer())
        if (out.length >= raw.contents.length * 0.95) continue
        const dict = ctx.obj({ Type: 'XObject', Subtype: 'Image', Width: nw, Height: nh, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode', Length: out.length })
        const sm = d.get(N('SMask')); if (sm) dict.set(N('SMask'), sm)
        ctx.assign(ref, PDFRawStream.of(dict, out))
        pictures++
      } catch { /* a picture the browser cannot read stays as it was */ }
    }
  }
  return { bytes: await doc.save({ useObjectStreams: true }), pictures }
}
