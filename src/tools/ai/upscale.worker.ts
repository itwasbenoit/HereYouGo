import { isRuntimeThread, openSession, ort } from './ort.ts'
import type { FromWorker, ToWorker } from './protocol.ts'
import { pieceToInput, placePiece, planTiles, fits } from './upscale.ts'

const post = (m: FromWorker) => self.postMessage(m)
let session: Promise<ort.InferenceSession> | undefined

async function upscale(file: Blob, scale: 2 | 4) {
  const s = await session!
  let bmp: ImageBitmap
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { return post({ kind: 'error', code: 'decode', message: "This picture can't be opened." }) }
  const w = bmp.width, h = bmp.height
  if (!fits(w, h, scale)) { bmp.close(); return post({ kind: 'error', code: 'memory', message: 'This picture is too big to make bigger. Try a smaller one.' }) }
  const src = new OffscreenCanvas(w, h)
  const sctx = src.getContext('2d', { willReadFrequently: true })!
  sctx.drawImage(bmp, 0, 0)
  bmp.close()
  const pixels = sctx.getImageData(0, 0, w, h).data

  const [ow, oh] = [w * scale, h * scale]
  const out = new Uint8ClampedArray(ow * oh * 4)
  const tiles = planTiles(w, h)
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i]
    const piece = new Uint8ClampedArray(t.sw * t.sh * 4)
    for (let y = 0; y < t.sh; y++) piece.set(pixels.subarray(((t.sy + y) * w + t.sx) * 4, ((t.sy + y) * w + t.sx + t.sw) * 4), y * t.sw * 4)
    const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', pieceToInput(piece, t.sw, t.sh), [1, 3, t.sh, t.sw]) })
    const o = r[s.outputNames[0]]
    placePiece(out, ow, t, o.data as Float32Array, o.dims[3], o.dims[2], scale === 4 ? 1 : 2)
    post({ kind: 'progress', stage: 'work', fraction: (i + 1) / tiles.length })
  }

  // The model only sees colour. A picture with see-through parts keeps its see-through shape, stretched smoothly.
  let seeThrough = false
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) { seeThrough = true; break }
  if (seeThrough) {
    const a = new ImageData(w, h)
    for (let i = 0; i < w * h; i++) { a.data[i * 4] = a.data[i * 4 + 1] = a.data[i * 4 + 2] = pixels[i * 4 + 3]; a.data[i * 4 + 3] = 255 }
    sctx.putImageData(a, 0, 0)
    const big = new OffscreenCanvas(ow, oh)
    const bctx = big.getContext('2d', { willReadFrequently: true })!
    bctx.imageSmoothingQuality = 'high'
    bctx.drawImage(src, 0, 0, ow, oh)
    const stretched = bctx.getImageData(0, 0, ow, oh).data
    for (let i = 0; i < ow * oh; i++) out[i * 4 + 3] = stretched[i * 4]
  }
  const result = new OffscreenCanvas(ow, oh)
  result.getContext('2d')!.putImageData(new ImageData(out, ow, oh), 0, 0)
  // always lossless here; the page re-encodes to the format the person picks
  post({ kind: 'upscale', blob: await result.convertToBlob({ type: 'image/png' }), width: ow, height: oh })
}

if (!isRuntimeThread()) {
  self.onmessage = async (e: MessageEvent<ToWorker>) => {
    const m = e.data
    try {
      if (m.kind === 'init') {
        post({ kind: 'progress', stage: 'start', fraction: 0 })
        session = openSession(m.model)
        await session
        post({ kind: 'ready' })
      } else if (m.kind === 'upscale') { await upscale(m.file, m.scale) }
    } catch (err) {
      const msg = String((err as Error)?.message ?? err)
      post({ kind: 'error', code: /memory|alloc/i.test(msg) ? 'memory' : 'failed', message: /memory|alloc/i.test(msg) ? 'Your browser ran out of memory. Try a smaller picture.' : 'Something went wrong. Try again.' })
    }
  }
}
