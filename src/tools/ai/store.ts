// Getting a model into memory: from Cache Storage when it is there, otherwise its parts from our own site, with progress.
// Runs on the page (not in a worker). Every byte is checked against the pinned SHA-256.
import { partSize, type Model } from './models.ts'
import { t } from '../../i18n/index.ts'

const CACHE = 'hereyougo-models-v1'

export interface Fetched { bytes: ArrayBuffer; /** it was already on this device */ cached: boolean }

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')

export async function sha256(b: ArrayBuffer): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', b))
}

const cacheOf = async () => (typeof caches === 'undefined' ? undefined : await caches.open(CACHE).catch(() => undefined))
/** One cache entry for the whole model, named after its first part. */
const keyOf = (m: Model) => m.parts[0].replace(/\d+\.bin$/, 'whole')

/** Is this model already on the device? (Then there is nothing to download and nothing to warn about.) */
export async function isCached(m: Model): Promise<boolean> {
  try { return !!(await (await cacheOf())?.match(keyOf(m))) } catch { return false }
}

async function forget(m: Model) { try { await (await cacheOf())?.delete(keyOf(m)) } catch { /* nothing to forget */ } }

/** a failure with a message already fit for the person (anything else becomes the generic "check your connection") */
class DownloadError extends Error {}
const cancelled = () => Object.assign(new Error('Stopped.'), { code: 'cancelled' })

/**
 * `onProgress` gets 0..1 while downloading. `signal` stops the download. A saved copy that no longer matches is thrown
 * away and downloaded again once.
 */
export async function fetchModel(m: Model, onProgress: (f: number) => void, signal?: AbortSignal): Promise<Fetched> {
  const cache = await cacheOf()
  try {
    const hit = await cache?.match(keyOf(m))
    if (hit) {
      const bytes = await hit.arrayBuffer()
      if (bytes.byteLength === m.bytes && (await sha256(bytes)) === m.sha256) return { bytes, cached: true }
      await forget(m)
    }
  } catch { /* an unreadable cache is the same as an empty one */ }

  const out = new Uint8Array(m.bytes)
  let got = 0
  try {
    for (let i = 0; i < m.parts.length; i++) {
      const res = await fetch(m.parts[i], { signal, credentials: 'omit' })
      if (!res.ok || !res.body) throw new DownloadError(t('Could not get the {label} (error {status}). Try again in a moment.', { label: t(m.label), status: res.status }))
      const start = got, want = partSize(m, i)
      const reader = res.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (got + value.length > start + want) throw new DownloadError(t('The download was not the file we expected.'))
        out.set(value, got)
        got += value.length
        onProgress(got / m.bytes)
      }
      if (got !== start + want) throw new DownloadError(t('The download was not the file we expected.'))
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw cancelled()
    if (e instanceof DownloadError) throw e
    throw new Error(t('Could not get the {label}. Check your internet connection and try again.', { label: t(m.label) }))
  }
  if ((await sha256(out.buffer)) !== m.sha256) throw new Error(t('The {label} did not download correctly. Try again.', { label: t(m.label) }))
  try { await cache?.put(keyOf(m), new Response(out, { headers: { 'content-type': 'application/octet-stream' } })) } catch { /* private mode: it just downloads again next time */ }
  return { bytes: out.buffer, cached: false }
}
