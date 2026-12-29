import { installNetMeter } from '../../lib/netmeter.ts'
import { PicGifError, renderPicturesGif } from './render.ts'
import type { PicGifSettings } from './settings.ts'

export interface PicGifRequest { pictures: Blob[]; settings: PicGifSettings }
export type PicGifResponse =
  | { kind: 'progress'; done: number; of: number; phase: 'colours' | 'frames' }
  | { kind: 'done'; blob: Blob; width: number; height: number; frames: number; seconds: number }
  | { kind: 'error'; code: string; message: string }
  | { kind: 'net'; requests: number; uploadedBytes: number }

const post = (m: PicGifResponse) => self.postMessage(m)
installNetMeter((s) => post({ kind: 'net', ...s }))

self.onmessage = async (e: MessageEvent<PicGifRequest>) => {
  try {
    const r = await renderPicturesGif(e.data.pictures, e.data.settings, (done, of, phase) => post({ kind: 'progress', done, of, phase }))
    post({ kind: 'done', ...r })
  } catch (err) {
    post({ kind: 'error', code: err instanceof PicGifError ? err.code : 'failed', message: (err as Error)?.message ?? 'Something went wrong.' })
  }
}
