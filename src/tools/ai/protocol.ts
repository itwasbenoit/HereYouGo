// What the page and the AI workers say to each other. Types only.

export type ToWorker =
  | { kind: 'init'; model: ArrayBuffer }
  | { kind: 'cutout'; file: Blob }
  | { kind: 'upscale'; file: Blob; scale: 2 | 4 }

export type FromWorker =
  | { kind: 'ready' }
  /** `stage` says what is going on: getting the model going, or the real work */
  | { kind: 'progress'; stage: 'start' | 'work'; fraction: number }
  | { kind: 'cutout'; blob: Blob; width: number; height: number }
  | { kind: 'upscale'; blob: Blob; width: number; height: number }
  | { kind: 'error'; code: 'cancelled' | 'decode' | 'memory' | 'failed'; message: string }
