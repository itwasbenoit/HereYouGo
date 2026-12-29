import { applyAlpha, fitEdge, MODEL_SIDE, tidy, toAlpha, toInput } from './cutout.ts'
import { isRuntimeThread, openSession, ort } from './ort.ts'
import type { FromWorker, ToWorker } from './protocol.ts'

const post = (m: FromWorker, transfer: Transferable[] = []) => self.postMessage(m, transfer)
let session: Promise<ort.InferenceSession> | undefined

async function cutout(file: Blob) {
  const s = await session!
  post({ kind: 'progress', stage: 'work', fraction: 0.05 })
  let bmp: ImageBitmap
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { return post({ kind: 'error', code: 'decode', message: "This picture can't be opened." }) }
  const [w, h] = fitEdge(bmp.width, bmp.height)
  const full = new OffscreenCanvas(w, h)
  const fctx = full.getContext('2d', { willReadFrequently: true })!
  fctx.imageSmoothingQuality = 'high'
  fctx.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  const pixels = fctx.getImageData(0, 0, w, h)

  const small = new OffscreenCanvas(MODEL_SIDE, MODEL_SIDE)
  const sctx = small.getContext('2d', { willReadFrequently: true })!
  sctx.imageSmoothingQuality = 'high'
  sctx.drawImage(full, 0, 0, MODEL_SIDE, MODEL_SIDE)
  const input = toInput(sctx.getImageData(0, 0, MODEL_SIDE, MODEL_SIDE).data)
  post({ kind: 'progress', stage: 'work', fraction: 0.15 })

  const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, MODEL_SIDE, MODEL_SIDE]) })
  const logits = out[s.outputNames[0]].data as Float32Array
  post({ kind: 'progress', stage: 'work', fraction: 0.85 })

  // the mask is 512 wide: stretch it to the picture with the browser's smooth scaling, then cut
  const alpha = tidy(toAlpha(logits))
  const mask = new ImageData(MODEL_SIDE, MODEL_SIDE)
  for (let i = 0; i < alpha.length; i++) { mask.data[i * 4] = mask.data[i * 4 + 1] = mask.data[i * 4 + 2] = alpha[i]; mask.data[i * 4 + 3] = 255 }
  sctx.putImageData(mask, 0, 0)
  const big = new OffscreenCanvas(w, h)
  const bctx = big.getContext('2d', { willReadFrequently: true })!
  bctx.imageSmoothingQuality = 'high'
  bctx.drawImage(small, 0, 0, w, h)
  const stretched = bctx.getImageData(0, 0, w, h).data
  const m = new Uint8ClampedArray(w * h)
  for (let i = 0; i < m.length; i++) m[i] = stretched[i * 4]
  applyAlpha(pixels.data, m)
  fctx.putImageData(pixels, 0, 0)
  const blob = await full.convertToBlob({ type: 'image/png' })
  post({ kind: 'cutout', blob, width: w, height: h })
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
      } else if (m.kind === 'cutout') await cutout(m.file)
    } catch (err) {
      const msg = String((err as Error)?.message ?? err)
      post({ kind: 'error', code: /memory|alloc/i.test(msg) ? 'memory' : 'failed', message: /memory|alloc/i.test(msg) ? 'Your browser ran out of memory. Try a smaller picture.' : 'Something went wrong. Try again.' })
    }
  }
}
