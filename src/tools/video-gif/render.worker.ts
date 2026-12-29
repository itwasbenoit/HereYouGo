import { installNetMeter } from '../../lib/netmeter.ts'
import { renderGif, VideoError } from './render.ts'
import type { GifSettings } from './settings.ts'

export interface RenderRequest { file: File; settings: GifSettings }
export type RenderResponse =
  | { kind: 'progress'; done: number; of: number; phase: 'colours' | 'frames' }
  | { kind: 'done'; blob: Blob; width: number; height: number; frames: number; seconds: number }
  | { kind: 'error'; code: string; message: string }
  | { kind: 'net'; requests: number; uploadedBytes: number }

const post = (m: RenderResponse) => self.postMessage(m)
installNetMeter((s) => post({ kind: 'net', ...s }))

self.onmessage = async (e: MessageEvent<RenderRequest>) => {
  try {
    const r = await renderGif(e.data.file, e.data.settings, (done, of, phase) => post({ kind: 'progress', done, of, phase }))
    post({ kind: 'done', ...r })
  } catch (err) {
    post({ kind: 'error', code: err instanceof VideoError ? err.code : 'failed', message: (err as Error)?.message ?? 'Something went wrong.' })
  }
}
