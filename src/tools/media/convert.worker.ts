import { installNetMeter } from '../../lib/netmeter.ts'
import { convertMedia, MediaError, type Sink } from './convert.ts'
import type { MediaInfo, MediaSettings } from './settings.ts'

export interface ConvertRequest { file: File; settings: MediaSettings; info: MediaInfo; sink: Sink }
export type ConvertResponse =
  | { kind: 'progress'; fraction: number }
  | { kind: 'done'; blob?: Blob; bytes: number; saved: boolean }
  | { kind: 'error'; code: string; message: string }
  | { kind: 'net'; requests: number; uploadedBytes: number }

const post = (m: ConvertResponse) => self.postMessage(m)
installNetMeter((s) => post({ kind: 'net', ...s }))

self.onmessage = async (e: MessageEvent<ConvertRequest>) => {
  try {
    let last = 0
    const r = await convertMedia(e.data.file, e.data.settings, e.data.info, e.data.sink, (fraction) => {
      const now = performance.now()
      if (now - last > 100 || fraction >= 1) { last = now; post({ kind: 'progress', fraction }) }
    })
    post({ kind: 'done', ...r })
  } catch (err) {
    post({ kind: 'error', code: err instanceof MediaError ? err.code : 'failed', message: (err as Error)?.message ?? 'Something went wrong.' })
  }
}
