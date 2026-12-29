import { runWorker, type WorkerRun } from '../../lib/workerRun.ts'
import type { RenderRequest, RenderResponse } from './render.worker.ts'
import type { GifSettings } from './settings.ts'

export interface GifOut { blob: Blob; width: number; height: number; frames: number; seconds: number }
export type GifRun = WorkerRun<GifOut>

export function runGif(file: File, settings: GifSettings, onProgress: (fraction: number, phase: 'colours' | 'frames') => void): GifRun {
  const w = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' })
  return runWorker<RenderResponse, GifOut>(w, { file, settings } satisfies RenderRequest, (m) => {
    if (m.kind === 'progress') { onProgress(m.done / Math.max(1, m.of), m.phase); return }
    return { blob: m.blob, width: m.width, height: m.height, frames: m.frames, seconds: m.seconds }
  })
}
