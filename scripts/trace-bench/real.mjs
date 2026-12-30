// Run the app's own pipeline (src/tools/image-svg/pipeline.ts) over the corpus. usage: node real.mjs outdir
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const vt = require('@visioncortex/vtracer'); const { PNG } = require('pngjs'); const jpeg = require('jpeg-js')
const { traceRgba } = await import('../../src/tools/image-svg/pipeline.ts')
const { DEFAULT_TRACE, withLook } = await import('../../src/tools/image-svg/settings.ts')
const out = process.argv[2]; mkdirSync(out, { recursive: true }); const dir = process.env.CORPUS ?? '' + (process.env.BENCH ?? '/tmp/bench') + '/corpus'
const variants = JSON.parse(process.env.VARIANTS ?? '{}')
const dec = (f) => { const b = readFileSync(`${dir}/${f}`); if (f.endsWith('.png')) { const p = PNG.sync.read(b); return { w: p.width, h: p.height, data: p.data } } const j = jpeg.decode(b, { useTArray: true }); return { w: j.width, h: j.height, data: j.data } }
const vectorize = (px, w, h, o) => vt.convertPixels(px, w, h, o)
const meta = []
const cfgs = { logo: withLook(DEFAULT_TRACE, 'logo'), art: withLook(DEFAULT_TRACE, 'art'), photo: withLook(DEFAULT_TRACE, 'photo'), bw: withLook(DEFAULT_TRACE, 'bw'), ...Object.fromEntries(Object.entries(variants).map(([k, v]) => [k, { ...DEFAULT_TRACE, ...v }])) }
for (const f of readdirSync(dir)) {
  const im = dec(f)
  for (const [name, t] of Object.entries(cfgs)) {
    const px = new Uint8ClampedArray(im.data); const T = Date.now()
    const svg = traceRgba(px, im.w, im.h, t, vectorize); const ms = Date.now() - T
    writeFileSync(`${out}/${f}__real-${name}.svg`, svg); meta.push({ f, name: 'real-' + name, bytes: svg.length, ms, paths: (svg.match(/<path/g) || []).length, w: im.w, h: im.h })
  }
}
writeFileSync(`${out}/meta.json`, JSON.stringify(meta)); console.log('done', meta.length)
