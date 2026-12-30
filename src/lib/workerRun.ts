import { addNet } from './netmeter.ts'
import { t } from '../i18n/index.ts'

export interface WorkerRun<T> { promise: Promise<T>; cancel: () => void }

/** Every worker in the app speaks the same few words: 'net' (what was sent), 'error', and its own progress/done. */
type Common = { kind: 'net'; requests: number; uploadedBytes: number } | { kind: 'error'; code: string; message: string }

/**
 * One worker, one run. `onMessage` sees every message that is not 'net' or 'error'; return a value from it to finish the
 * run with that value. Stopping a run ends its worker, which is the surest way to stop decoding and encoding.
 */
export function runWorker<M extends { kind: string }, T>(worker: Worker, request: unknown, onMessage: (m: Exclude<M, Common>) => T | undefined): WorkerRun<T> {
  let reject: (e: Error) => void
  const promise = new Promise<T>((res, rej) => {
    reject = rej
    worker.onmessage = (e: MessageEvent<M | Common>) => {
      const m = e.data
      if (m.kind === 'net') return addNet({ requests: (m as Common & { kind: 'net' }).requests, uploadedBytes: (m as Common & { kind: 'net' }).uploadedBytes })
      if (m.kind === 'error') { worker.terminate(); const x = m as Common & { kind: 'error' }; return rej(Object.assign(new Error(t(x.message)), { code: x.code })) } // a worker has no language: its (fixed) messages are translated here
      const out = onMessage(m as Exclude<M, Common>)
      if (out !== undefined) { worker.terminate(); res(out) }
    }
    worker.onerror = (e) => { worker.terminate(); rej(new Error(e.message || t('Something went wrong.'))) }
    worker.postMessage(request)
  })
  return { promise, cancel: () => { worker.terminate(); reject(Object.assign(new Error('Stopped.'), { code: 'cancelled' })) } }
}
