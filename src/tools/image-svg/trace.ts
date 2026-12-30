// Picture -> SVG, in a worker. Takes the canvas the converter already made (after turning, cropping and sizing),
// so every other control in the app works the same for SVG as for JPG or PNG.
import { fitSize } from '../image-convert/size.ts'
import { traceRgba } from './pipeline.ts'
import { TRACE_EDGE, type TraceSettings } from './settings.ts'
import wasmUrl from './vendor/vtracer_wasm_bg.wasm?url'

export async function traceCanvas(source: OffscreenCanvas, t: TraceSettings): Promise<Blob> {
  const { vectorize_rgba, initVtracer } = await import('./vendor/vtracer.ts')
  await initVtracer(wasmUrl)
  const [w, h] = [source.width, source.height]
  const [tw, th] = fitSize(w, h, { maxEdge: TRACE_EDGE })
  let canvas = source
  if (tw !== w || th !== h) {
    canvas = new OffscreenCanvas(tw, th)
    const c = canvas.getContext('2d')!
    c.imageSmoothingQuality = 'high'
    c.drawImage(source, 0, 0, tw, th)
  }
  const px = canvas.getContext('2d')!.getImageData(0, 0, tw, th).data
  const svg = traceRgba(px, tw, th, t, vectorize_rgba)
  // traced at tw x th; the file says it is w x h
  return new Blob([svg.replace(/<svg width="\d+" height="\d+"/, `<svg width="${w}" height="${h}"`)], { type: 'image/svg+xml' })
}
