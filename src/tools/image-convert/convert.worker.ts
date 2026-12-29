import { installNetMeter } from '../../lib/netmeter.ts'
import { ConvertError, convertImage, type ConvertOptions } from './convert.ts'

export interface WorkerRequest { id: number; file: File; options: ConvertOptions }
export type WorkerResponse =
  | { kind: 'done'; id: number; blob: Blob; from: string | null; decoder: 'native' | 'wasm'; width: number; height: number; srcWidth: number; srcHeight: number }
  | { kind: 'error'; id: number; code: string; message: string }
  | { kind: 'net'; requests: number; uploadedBytes: number }

const post = (m: WorkerResponse) => self.postMessage(m)
installNetMeter((s) => post({ kind: 'net', ...s }))

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const { id, file, options } = e.data
  try {
    const r = await convertImage(file, options)
    post({ kind: 'done', id, blob: r.blob, from: r.from, decoder: r.decoder, width: r.width, height: r.height, srcWidth: r.srcWidth, srcHeight: r.srcHeight })
  } catch (err) {
    const ce = err instanceof ConvertError ? err : null
    post({ kind: 'error', id, code: ce?.code ?? 'decode-failed', message: (err as Error)?.message ?? 'Conversion failed.' })
  }
}
