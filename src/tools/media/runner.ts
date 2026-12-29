import { addNet } from '../../lib/netmeter.ts'
import type { ConvertRequest, ConvertResponse } from './convert.worker.ts'
import type { Sink } from './convert.ts'
import type { MediaInfo, MediaSettings } from './settings.ts'

export interface MediaOut { blob?: Blob; bytes: number; saved: boolean }
export interface MediaRun { promise: Promise<MediaOut>; cancel: () => void }

/** One worker per run. Stopping a run ends its worker, which is the surest way to stop decoding and encoding. */
export function runMedia(file: File, settings: MediaSettings, info: MediaInfo, sink: Sink, onProgress: (fraction: number) => void): MediaRun {
  const w = new Worker(new URL('./convert.worker.ts', import.meta.url), { type: 'module' })
  let reject: (e: Error) => void
  const promise = new Promise<MediaOut>((res, rej) => {
    reject = rej
    w.onmessage = (e: MessageEvent<ConvertResponse>) => {
      const m = e.data
      if (m.kind === 'net') return addNet({ requests: m.requests, uploadedBytes: m.uploadedBytes })
      if (m.kind === 'progress') return onProgress(m.fraction)
      w.terminate()
      if (m.kind === 'done') res({ blob: m.blob, bytes: m.bytes, saved: m.saved })
      else rej(Object.assign(new Error(m.message), { code: m.code }))
    }
    w.onerror = (e) => { w.terminate(); rej(new Error(e.message || 'Something went wrong.')) }
    w.postMessage({ file, settings, info, sink } satisfies ConvertRequest)
  })
  return { promise, cancel: () => { w.terminate(); reject(Object.assign(new Error('Stopped.'), { code: 'cancelled' })) } }
}
