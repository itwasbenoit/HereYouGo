// The two AI models, pinned. Pure data: no DOM, so the build plugin reads it too.
// They are served from our own site (build/models.ts fetches each pinned file at build time, checks its SHA-256 and
// splits it into parts under the 25 MiB file cap of Cloudflare Pages). So the page never talks to anyone else, and the
// strict CSP (`connect-src 'self'`) holds for the AI features too. The page downloads the parts once, checks the SHA-256
// again, keeps the model in Cache Storage and works offline afterwards.

export interface Model {
  id: string
  /** plain words, for "Downloading the cutout model" */
  label: string
  bytes: number
  sha256: string
  /** where the parts are, in order */
  parts: string[]
  /** where the licence and credits are */
  source: string
}

/** Each part is at most this big (Pages refuses files over 25 MiB). */
export const PART_BYTES = 12 * 1024 * 1024

const partsOf = (id: string, bytes: number) => Array.from({ length: Math.ceil(bytes / PART_BYTES) }, (_, i) => `/models/${id}/${i}.bin`)
/** The size of one part of a model (the last one is the rest). */
export const partSize = (m: { bytes: number }, i: number) => Math.min(PART_BYTES, m.bytes - i * PART_BYTES)

/** BiRefNet-lite, 512 px, weights stored as INT8 and computed in FP32. MIT. */
export const CUTOUT_MODEL: Model = {
  id: 'birefnet-lite-512-w8',
  label: 'cutout model',
  bytes: 47_428_513,
  sha256: '0e09ca2fa4af5e2332f6b0140a6de4a6deb0c64414cfc6709fc6a98bb3c4d9f1',
  parts: partsOf('birefnet-lite-512-w8', 47_428_513),
  source: 'BiRefNet (MIT)',
}

/** Real-ESRGAN general x4 v3, FP32. BSD-3-Clause. */
export const UPSCALE_MODEL: Model = {
  id: 'realesr-general-x4v3',
  label: 'sharpening model',
  bytes: 4_866_418,
  sha256: '5518a106453e751655edc12f208973207ab8355d0cafc1816b8a9041b01810dd',
  parts: partsOf('realesr-general-x4v3', 4_866_418),
  source: 'Real-ESRGAN (BSD-3-Clause)',
}

export const MODELS = [CUTOUT_MODEL, UPSCALE_MODEL]
