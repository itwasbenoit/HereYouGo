// Reading PDFs with PDF.js: page pictures, and the pictures inside a PDF. Main thread (PDF.js has its own worker).
import * as pdfjs from 'pdfjs-dist'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { t } from '../../i18n/index.ts'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export interface PdfInfo { doc: PDFDocumentProxy; numPages: number }

/** Open a PDF. Throws a plain-words Error for locked or broken files. */
export async function openPdf(file: File): Promise<PdfInfo> {
  const data = new Uint8Array(await file.arrayBuffer())
  try {
    const doc = await pdfjs.getDocument({
      data, wasmUrl: '/pdfjs/wasm/', standardFontDataUrl: '/pdfjs/standard_fonts/', cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, iccUrl: '/pdfjs/iccs/',
    }).promise
    return { doc, numPages: doc.numPages }
  } catch (e) {
    if ((e as Error).name === 'PasswordException') throw new Error(t('This PDF is locked with a password. Unlock it first, then try again.'))
    throw new Error(t("This PDF can't be read. It may be damaged."))
  }
}

// One page is drawn at a time: many at once would freeze a phone.
let chain: Promise<unknown> = Promise.resolve()
const inLine = <T,>(job: () => Promise<T>): Promise<T> => { const p = chain.then(job, job); chain = p.catch(() => {}); return p }

/** Draw a page into a canvas, `turn` degrees on top of the page's own turn. Returns false if it was cancelled. */
export function drawPage(doc: PDFDocumentProxy, n: number, canvas: HTMLCanvasElement, opts: { width?: number; scale?: number; turn?: number; cancelled?: () => boolean }): Promise<boolean> {
  return inLine(async () => {
    if (opts.cancelled?.()) return false
    const page = await doc.getPage(n)
    const rotation = (page.rotate + (opts.turn ?? 0)) % 360
    const base = page.getViewport({ scale: 1, rotation })
    let scale = opts.scale ?? (opts.width ?? 220) / base.width
    // Phones cannot make huge canvases (Safari stops near 16 million pixels).
    scale = Math.min(scale, Math.sqrt(16_000_000 / (base.width * base.height)))
    const viewport = page.getViewport({ scale, rotation })
    canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas, canvasContext: ctx, viewport }).promise
    page.cleanup()
    return !opts.cancelled?.()
  })
}

export const canvasToBlob = (c: HTMLCanvasElement, type: 'image/jpeg' | 'image/png', quality = 0.92) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error(t('Could not make the picture')))), type, quality))

/** The size of a page in points, as shown (turn included). */
export async function pageSize(doc: PDFDocumentProxy, n: number) {
  const v = (await doc.getPage(n)).getViewport({ scale: 1 })
  return { w: v.width, h: v.height }
}

export interface Found { id: string; page: number; width: number; height: number; canvas: HTMLCanvasElement }

interface RawImage { width: number; height: number; kind?: number; data?: Uint8ClampedArray | Uint8Array; bitmap?: ImageBitmap }

function toCanvas(img: RawImage): HTMLCanvasElement | null {
  const { width: w, height: h } = img
  if (!w || !h) return null
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const ctx = c.getContext('2d')!
  if (img.bitmap) { ctx.drawImage(img.bitmap, 0, 0); return c }
  if (!img.data) return null
  const out = new Uint8ClampedArray(w * h * 4)
  const d = img.data
  if (img.kind === 3 || d.length === w * h * 4) out.set(d.subarray(0, out.length))
  else if (img.kind === 2 || d.length === w * h * 3) for (let i = 0, j = 0; i < w * h; i++) { out[j++] = d[i * 3]; out[j++] = d[i * 3 + 1]; out[j++] = d[i * 3 + 2]; out[j++] = 255 }
  else { // 1 bit per pixel, rows padded to whole bytes
    const row = (w + 7) >> 3
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = (d[y * row + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0; const j = (y * w + x) * 4; out[j] = out[j + 1] = out[j + 2] = v; out[j + 3] = 255 }
  }
  ctx.putImageData(new ImageData(out, w, h), 0, 0)
  return c
}

/** Every real picture inside the PDF (not the page itself). Tiny ones (icons, bullets) are skipped. */
export async function findImages(doc: PDFDocumentProxy, onFound: (f: Found) => void, onPage?: (n: number) => void, cancelled?: () => boolean): Promise<void> {
  const seen = new Set<string>()
  const { OPS } = pdfjs
  for (let n = 1; n <= doc.numPages; n++) {
    if (cancelled?.()) return
    onPage?.(n)
    const page = await doc.getPage(n)
    const list = await page.getOperatorList()
    for (let i = 0; i < list.fnArray.length; i++) {
      const fn = list.fnArray[i]
      let raw: RawImage | undefined, id: string
      if (fn === OPS.paintImageXObject) {
        id = String(list.argsArray[i][0])
        if (seen.has(id)) continue
        seen.add(id)
        const store = id.startsWith('g_') ? page.commonObjs : page.objs
        raw = await new Promise<RawImage | undefined>((res) => { const t = setTimeout(() => res(undefined), 4000); store.get(id, (v: RawImage) => { clearTimeout(t); res(v) }) })
      } else if (fn === OPS.paintInlineImageXObject) {
        raw = list.argsArray[i][0] as RawImage
        id = `inline-${n}-${i}`
      } else continue
      if (!raw || Math.min(raw.width, raw.height) < 24) continue
      const canvas = toCanvas(raw)
      if (canvas) onFound({ id, page: n, width: canvas.width, height: canvas.height, canvas })
    }
    page.cleanup()
    await new Promise((r) => setTimeout(r)) // let the page breathe between pages
  }
}

