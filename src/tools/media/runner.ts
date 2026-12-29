import { runWorker, type WorkerRun } from '../../lib/workerRun.ts'
import type { ConvertRequest, ConvertResponse } from './convert.worker.ts'
import type { Sink } from './convert.ts'
import type { MediaInfo, MediaSettings } from './settings.ts'

export interface MediaOut { blob?: Blob; bytes: number; saved: boolean }
export type MediaRun = WorkerRun<MediaOut>

export function runMedia(file: File, settings: MediaSettings, info: MediaInfo, sink: Sink, onProgress: (fraction: number) => void): MediaRun {
  const w = new Worker(new URL('./convert.worker.ts', import.meta.url), { type: 'module' })
  return runWorker<ConvertResponse, MediaOut>(w, { file, settings, info, sink } satisfies ConvertRequest, (m) => {
    if (m.kind === 'progress') { onProgress(m.fraction); return }
    return { blob: m.blob, bytes: m.bytes, saved: m.saved }
  })
}
