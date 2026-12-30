// The page's side of an AI worker: get the model (once), start the worker with it, then run pictures one at a time.
// Stopping a run ends the worker (the surest way to stop the maths); the next run starts a fresh one from the model
// that is already in memory.
import type { Model } from './models.ts'
import type { FromWorker, ToWorker } from './protocol.ts'
import { fetchModel } from './store.ts'
import { t } from '../../i18n/index.ts'

export type Stage = 'download' | 'start' | 'work'
export interface Run<T> { promise: Promise<T>; cancel: () => void }
type Result<K extends FromWorker['kind']> = Extract<FromWorker, { kind: K }>

export class AiClient {
  private bytes: ArrayBuffer | undefined
  private worker: Worker | undefined
  private model: Model
  private make: () => Worker
  constructor(model: Model, make: () => Worker) { this.model = model; this.make = make }

  /** Make sure the model is in memory. */
  async prepare(onProgress: (f: number) => void, signal?: AbortSignal): Promise<void> {
    if (this.bytes) return
    this.bytes = (await fetchModel(this.model, onProgress, signal)).bytes
  }

  /** Run one request. `prepare` must have finished. `kind` is the answer to wait for. */
  run<K extends 'cutout' | 'upscale'>(request: ToWorker & { kind: K }, onProgress: (stage: Stage, fraction: number) => void): Run<Result<K>> {
    let rejectRun: (e: Error) => void = () => {}
    const promise = new Promise<Result<K>>((resolve, reject) => {
      rejectRun = reject
      const fresh = !this.worker
      const w = (this.worker ??= this.make())
      w.onmessage = (e: MessageEvent<FromWorker>) => {
        const m = e.data
        if (m.kind === 'progress') onProgress(m.stage, m.fraction)
        else if (m.kind === 'ready') w.postMessage(request)
        else if (m.kind === 'error') { if (m.code !== 'decode') this.end(); reject(Object.assign(new Error(m.message), { code: m.code })) }
        else if (m.kind === request.kind) resolve(m as Result<K>)
      }
      w.onerror = (e) => { this.end(); reject(new Error(e.message || t('Something went wrong. Try again.'))) }
      if (fresh) w.postMessage({ kind: 'init', model: this.bytes! } satisfies ToWorker)
      else w.postMessage(request)
    })
    return { promise, cancel: () => { this.end(); rejectRun(Object.assign(new Error('Stopped.'), { code: 'cancelled' })) } }
  }

  private end() { this.worker?.terminate(); this.worker = undefined }
  dispose() { this.end(); this.bytes = undefined }
}
