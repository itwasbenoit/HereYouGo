import type { Capabilities } from '../lib/planner.ts'

/** Ask this browser what it can really do, instead of guessing from its name. */
export async function probeCaps(): Promise<Capabilities> {
  let webpEncode = false
  try {
    const canvas = new OffscreenCanvas(2, 2)
    canvas.getContext('2d') // a canvas with no drawing context cannot encode
    const blob = await canvas.convertToBlob({ type: 'image/webp' })
    webpEncode = blob.type === 'image/webp' // Safari answers with a PNG
  } catch { /* no OffscreenCanvas encode support */ }
  // Video frames come from WebCodecs; Safari 16.4+, Chrome 94+, Firefox 130+ have it.
  const videoDecode = typeof VideoDecoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
  return { webpEncode, videoDecode }
}
