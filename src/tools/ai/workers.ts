// One line per worker, written out so the bundler can find each file.
export const cutoutWorker = () => new Worker(new URL('./cutout.worker.ts', import.meta.url), { type: 'module' })
export const upscaleWorker = () => new Worker(new URL('./upscale.worker.ts', import.meta.url), { type: 'module' })
