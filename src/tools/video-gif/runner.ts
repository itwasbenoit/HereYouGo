import { addNet } from '../../lib/netmeter.ts'
import type { RenderRequest, RenderResponse } from './render.worker.ts'
import type { GifSettings } from './settings.ts'

export interface GifOut { blob: Blob; width: number; height: number; frames: number; seconds: number }
export interface GifRun { promise: Promise<GifOut>; cancel: () => void }

/** One worker per run. Stopping a run just ends its worker, which is the surest way to stop decoding. */
export function runGif(file: File, settings: GifSettings, onProgress: (fraction: number, phase: 'colours' | 'frames') => void): GifRun {
  const w = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' })
  let reject: (e: Error) => void
  const promise = new Promise<GifOut>((res, rej) => {
    reject = rej
    w.onmessage = (e: MessageEvent<RenderResponse>) => {
      const m = e.data
      if (m.kind === 'net') return addNet({ requests: m.requests, uploadedBytes: m.uploadedBytes })
      if (m.kind === 'progress') return onProgress(m.done / Math.max(1, m.of), m.phase)
      w.terminate()
      if (m.kind === 'done') res({ blob: m.blob, width: m.width, height: m.height, frames: m.frames, seconds: m.seconds })
      else rej(Object.assign(new Error(m.message), { code: m.code }))
    }
    w.onerror = (e) => { w.terminate(); rej(new Error(e.message || 'Something went wrong.')) }
    w.postMessage({ file, settings } satisfies RenderRequest)
  })
  return { promise, cancel: () => { w.terminate(); reject(Object.assign(new Error('Stopped.'), { code: 'cancelled' })) } }
}
