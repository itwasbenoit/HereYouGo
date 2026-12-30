// The smart edits as one job per picture: (HEIC -> PNG), remove or blur the background, make bigger. Main thread: it
// drives the workers, one picture at a time, and hands back an ordinary PNG that the normal photo flow carries on with
// (crop, size, format, quality). Slow work lives here so the rest of the workbench stays as it was.
import type { ConvertPool } from '../image-convert/runner.ts'
import { AiClient, type Run, type Stage } from './client.ts'
import { compose, encode } from './compose.ts'
import { CUTOUT_MODEL, UPSCALE_MODEL } from './models.ts'
import { aiKey, type AiJob } from './settings.ts'
import { bestScale, fits, type Scale } from './upscale.ts'
import { cutoutWorker, upscaleWorker } from './workers.ts'
import { t } from '../../i18n/index.ts'

export { aiKey }
/** Needs WebAssembly and a canvas that works off the page (every current browser; says no to old ones). */
export const aiSupported = () => typeof WebAssembly !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap !== 'undefined'

const stopped = () => Object.assign(new Error('Stopped.'), { code: 'cancelled' })
const BLUR = 0.5

export interface Made { file: File; /** how many times bigger it really is than the original (1, 2 or 4) */ factor: 1 | 2 | 4; /** plain words, when it could not be done exactly as asked */ note?: string }

export class AiPipeline {
  private cutout = new AiClient(CUTOUT_MODEL, cutoutWorker)
  private upscale = new AiClient(UPSCALE_MODEL, upscaleWorker)
  private epoch = 0
  private tail: Promise<unknown> = Promise.resolve()
  private stop: (() => void) | undefined
  private ac: AbortController | undefined

  /** Stop what is running and forget what is waiting. */
  abort() {
    this.epoch++
    this.ac?.abort(); this.stop?.()
    this.ac = this.stop = undefined
  }
  dispose() { this.abort(); this.cutout.dispose(); this.upscale.dispose() }

  /**
   * Make the smart-edited picture for one file. Pictures wait for their turn (one model run at a time).
   * `say` receives what is going on in plain words ("Downloading the cutout model… 40%").
   */
  make(file: File, heic: boolean, a: AiJob, pool: ConvertPool, say: (text: string) => void): Promise<Made> {
    const epoch = this.epoch
    const job = this.tail.then(() => { if (epoch !== this.epoch) throw stopped(); return this.exec(file, heic, a, pool, say, epoch) })
    this.tail = job.catch(() => {})
    return job
  }

  private async exec(file: File, heic: boolean, a: AiJob, pool: ConvertPool, say: (t: string) => void, epoch: number): Promise<Made> {
    const live = () => { if (epoch !== this.epoch) throw stopped() }
    const pct = (f: number) => `${Math.round(f * 100)}%`
    const run = async <K extends 'cutout' | 'upscale'>(c: AiClient, label: string, working: string, req: Parameters<AiClient['run']>[0] & { kind: K }) => {
      this.ac = new AbortController()
      await c.prepare((f) => say(t('Downloading the {label}… {pct}', { label: t(label), pct: pct(f) })), this.ac.signal); live()
      say(t('Getting ready…'))
      const r = c.run(req as never, (stage: Stage, f: number) => say(stage === 'work' && req.kind === 'upscale' ? `${working} ${pct(f)}` : stage === 'work' ? working : t('Getting ready…'))) as Run<{ blob: Blob; width: number; height: number }>
      this.stop = r.cancel
      try { return await r.promise } finally { this.stop = undefined }
    }

    // HEIC goes through the one decoder we ship; everything else the browser opens itself
    let cur: Blob = heic ? (await pool.run(file, { to: 'png', quality: 1, background: '#ffffff', maxEdge: 0, colors: 0 })).blob : file
    live()
    let w = 0, h = 0
    if (a.background !== 'keep') {
      const r = await run(this.cutout, CUTOUT_MODEL.label, t('Cutting out…'), { kind: 'cutout', file: cur }); live()
      w = r.width; h = r.height
      if (a.background === 'blur') {
        say(t('Blurring…'))
        const cutBmp = await createImageBitmap(r.blob), origBmp = await createImageBitmap(cur, { imageOrientation: 'from-image' })
        try { cur = await encode(compose(cutBmp, origBmp, { kind: 'blur', amount: BLUR }, w, h), 'png', 1) } finally { cutBmp.close(); origBmp.close() }
      } else cur = r.blob
    }
    let note: string | undefined
    let factor: 1 | 2 | 4 = 1
    if (a.factor !== 1) {
      const want: Scale = a.factor
      if (!w) { const b = await createImageBitmap(cur, { imageOrientation: 'from-image' }); w = b.width; h = b.height; b.close() }
      const scale: Scale | 0 = fits(w, h, want) ? want : bestScale(w, h)
      if (scale) {
        if (scale !== want) note = t('Too big to make it {want}× bigger, so it was made {scale}× bigger.', { want, scale })
        const r = await run(this.upscale, UPSCALE_MODEL.label, t('Making it bigger…'), { kind: 'upscale', file: cur, scale }); live()
        cur = r.blob; factor = scale
      } else note = t('This picture is too big to make bigger, so its size was kept.')
    }
    const name = file.name.replace(/\.[^./\\]+$/, '') + '.png'
    return { file: new File([cur], name, { type: 'image/png' }), factor, note }
  }
}
