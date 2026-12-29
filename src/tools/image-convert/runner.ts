import { addNet } from '../../lib/netmeter.ts'
import type { ConvertOptions } from './convert.ts'
import type { WorkerRequest, WorkerResponse } from './convert.worker.ts'
import type { ImageFormat } from './formats.ts'

export interface RunResult { blob: Blob; from: ImageFormat | null; decoder: 'native' | 'wasm'; width: number; height: number; srcWidth: number; srcHeight: number }
export class RunError extends Error { code: string; constructor(code: string, m: string) { super(m); this.code = code } }

interface Job { id: number; file: File; options: ConvertOptions; resolve: (r: RunResult) => void; reject: (e: Error) => void }

/** A tiny worker pool. Each HEIC WASM decode can use hundreds of MB, so keep it to 2 workers. */
export class ConvertPool {
  private idle: Worker[] = []
  private queue: Job[] = []
  private active = new Map<number, Job>()
  private nextId = 1
  private created = 0
  private max = Math.max(1, Math.min(2, (navigator.hardwareConcurrency ?? 2) - 1))

  run(file: File, options: ConvertOptions): Promise<RunResult> {
    return new Promise((resolve, reject) => {
      this.queue.push({ id: this.nextId++, file, options, resolve, reject })
      this.pump()
    })
  }

  private spawn(): Worker {
    this.created++
    const w = new Worker(new URL('./convert.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const m = e.data
      if (m.kind === 'net') return addNet({ requests: m.requests, uploadedBytes: m.uploadedBytes })
      const job = this.active.get(m.id)
      if (!job) return
      this.active.delete(m.id)
      this.idle.push(w)
      if (m.kind === 'done') job.resolve({ blob: m.blob, from: m.from as ImageFormat | null, decoder: m.decoder, width: m.width, height: m.height, srcWidth: m.srcWidth, srcHeight: m.srcHeight })
      else job.reject(new RunError(m.code, m.message))
      this.pump()
    }
    return w
  }

  private pump() {
    while (this.queue.length) {
      const w = this.idle.pop() ?? (this.created < this.max ? this.spawn() : null)
      if (!w) return
      const job = this.queue.shift()!
      this.active.set(job.id, job)
      w.postMessage({ id: job.id, file: job.file, options: job.options } satisfies WorkerRequest)
    }
  }
}
