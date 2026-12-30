// Pictures -> GIF. The pictures arrive already turned and cropped (the image workers did that), one blob each. Frames
// are decoded one at a time, so a hundred photos cost no more memory than two. Runs in a worker.
import { encodeGif } from '../video-gif/encode.ts'
import { clampSettings, frameSize, placement, TOLERANCE, type PicGifSettings } from './settings.ts'
import { t } from '../../i18n/index.ts'

export class PicGifError extends Error {
  code: 'cancelled' | 'unreadable'
  constructor(code: PicGifError['code'], message: string) { super(message); this.code = code }
}

export interface PicGifResult { blob: Blob; width: number; height: number; frames: number; seconds: number }
export type Progress = (done: number, of: number, phase: 'colours' | 'frames') => void

export async function renderPicturesGif(pictures: Blob[], wanted: PicGifSettings, onProgress?: Progress, signal?: AbortSignal): Promise<PicGifResult> {
  if (!pictures.length) throw new PicGifError('unreadable', t('Add some pictures first.'))
  const first = await createImageBitmap(pictures[0]).catch(() => { throw new PicGifError('unreadable', t("We couldn't read the first picture.")) })
  const s = clampSettings(wanted, first.width)
  const [w, h] = frameSize(first.width, first.height, s.width)
  first.close()
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const cs = Math.max(2, Math.round(s.seconds * 100))

  const { blob, frames } = await encodeGif({
    width: w, height: h, count: pictures.length, colors: s.colors, dither: s.dither, loop: s.loop, tolerance: TOLERANCE[s.detail],
    startCs: (i) => i * cs, endCs: pictures.length * cs,
    frames: async function* (at) {
      for (const i of at) {
        if (signal?.aborted) throw new PicGifError('cancelled', 'Stopped.')
        let bmp: ImageBitmap | undefined
        try { bmp = await createImageBitmap(pictures[i]) } catch { yield null; continue }
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = s.background; ctx.fillRect(0, 0, w, h)
        const p = placement(bmp.width, bmp.height, w, h, s.fit)
        ctx.drawImage(bmp, p.x, p.y, p.w, p.h)
        bmp.close()
        yield ctx.getImageData(0, 0, w, h).data
      }
    },
    onProgress, check: () => { if (signal?.aborted) throw new PicGifError('cancelled', 'Stopped.') },
  })
  if (!frames) throw new PicGifError('unreadable', t('None of the pictures could be read.'))
  return { blob, width: w, height: h, frames, seconds: pictures.length * s.seconds }
}
