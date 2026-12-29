import { runWorker, type WorkerRun } from '../../lib/workerRun.ts'
import type { PicGifRequest, PicGifResponse } from './render.worker.ts'
import type { PicGifSettings } from './settings.ts'

export interface PicGifOut { blob: Blob; width: number; height: number; frames: number; seconds: number }
export type PicGifRun = WorkerRun<PicGifOut>

export function runPicturesGif(pictures: Blob[], settings: PicGifSettings, onProgress: (fraction: number, phase: 'colours' | 'frames') => void): PicGifRun {
  const w = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' })
  return runWorker<PicGifResponse, PicGifOut>(w, { pictures, settings } satisfies PicGifRequest, (m) => {
    if (m.kind === 'progress') { onProgress(m.done / Math.max(1, m.of), m.phase); return }
    return { blob: m.blob, width: m.width, height: m.height, frames: m.frames, seconds: m.seconds }
  })
}
