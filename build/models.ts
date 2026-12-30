// Build plugin: puts the AI models on our own site. At build time each pinned model is fetched once from where it is
// published (kept in node_modules/.cache so later builds are offline), checked against its SHA-256 and emitted as parts
// under /models/<id>/<n>.bin. The dev server serves the same URLs. Needs a network the first time you build.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'
import { MODELS, PART_BYTES, type Model } from '../src/tools/ai/models.ts'

/** Where each model is published, pinned to a commit. (Never shipped to the browser.) */
const ORIGIN: Record<string, string> = {
  'birefnet-lite-512-w8': 'https://huggingface.co/pablitoooo/birefnet-lite-onnx-int8/resolve/64de76475c20bb5b656481b50e91dd7814f2d7f6/bilite-dc-w8.onnx',
  'realesr-general-x4v3': 'https://huggingface.co/vikasghodke/real-esrgan-onnx/resolve/f0ef07f729dde4b592487fa39f407447ccc54317/onnx/realesr-general-x4v3.onnx',
}

const CACHE = path.resolve('node_modules/.cache/hereyougo-models')
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const loaded = new Map<string, Promise<Buffer>>()

/** Shared CI addresses often get rate-limited (429) by Hugging Face, so retry with backoff. Set HF_TOKEN to authenticate. */
async function download(id: string, url: string): Promise<Buffer> {
  const headers: Record<string, string> = process.env.HF_TOKEN ? { authorization: `Bearer ${process.env.HF_TOKEN}` } : {}
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers })
      if (res.ok) return Buffer.from(await res.arrayBuffer())
      if (attempt >= 6 || (res.status < 500 && res.status !== 429)) throw new Error(`[models] ${id}: ${res.status} from ${url}`)
      const wait = Math.min(Number(res.headers.get('retry-after')) * 1000 || 5000 * 2 ** (attempt - 1), 60000)
      console.log(`[models] ${id}: ${res.status}, retrying in ${Math.round(wait / 1000)}s (${attempt}/5)`)
      await new Promise((r) => setTimeout(r, wait))
    } catch (e) {
      if (String(e).startsWith('Error: [models]') || attempt >= 6) throw e
      await new Promise((r) => setTimeout(r, 5000 * attempt))
    }
  }
}

function bytesOf(m: Model): Promise<Buffer> {
  let p = loaded.get(m.id)
  if (!p) {
    p = (async () => {
      const file = path.join(CACHE, `${m.sha256}.onnx`)
      if (fs.existsSync(file)) { const b = fs.readFileSync(file); if (sha(b) === m.sha256) return b }
      const url = ORIGIN[m.id]
      console.log(`[models] downloading ${m.id} (${Math.round(m.bytes / 1e6)} MB) once for the build`)
      const b = await download(m.id, url)
      if (b.length !== m.bytes || sha(b) !== m.sha256) throw new Error(`[models] ${m.id}: the file is not the pinned one`)
      fs.mkdirSync(CACHE, { recursive: true })
      fs.writeFileSync(file, b)
      return b
    })()
    loaded.set(m.id, p)
  }
  return p
}

export function modelFiles(): Plugin {
  return {
    name: 'hereyougo-models',
    configureServer(server) {
      server.middlewares.use('/models', (req, res, next) => {
        const m = /^\/([^/]+)\/(\d+)\.bin$/.exec(req.url ?? '')
        const model = m && MODELS.find((x) => x.id === m[1])
        if (!model || !m) return next()
        bytesOf(model).then((b) => {
          const i = +m[2]
          if (i >= model.parts.length) return next()
          res.setHeader('content-type', 'application/octet-stream')
          res.end(b.subarray(i * PART_BYTES, (i + 1) * PART_BYTES))
        }, (e) => { res.statusCode = 502; res.end(String(e)) })
      })
    },
    async generateBundle() {
      for (const model of MODELS) {
        const b = await bytesOf(model)
        model.parts.forEach((url, i) => this.emitFile({ type: 'asset', fileName: url.slice(1), source: b.subarray(i * PART_BYTES, (i + 1) * PART_BYTES) }))
      }
    },
  }
}
