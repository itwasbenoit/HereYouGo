import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const vt = require('@visioncortex/vtracer'); const { PNG } = require('pngjs'); const jpeg = require('jpeg-js')
const { traceRgba } = await import('../../src/tools/image-svg/pipeline.ts')
const { DEFAULT_TRACE, withLook } = await import('../../src/tools/image-svg/settings.ts')
const [out, look, sweepJson] = process.argv.slice(2); mkdirSync(out, { recursive: true }); const dir = process.env.CORPUS
const sweep = JSON.parse(sweepJson)
const dec = (f) => { const b = readFileSync(`${dir}/${f}`); if (f.endsWith('.png')) { const p = PNG.sync.read(b); return { w: p.width, h: p.height, data: p.data } } const j = jpeg.decode(b, { useTArray: true }); return { w: j.width, h: j.height, data: j.data } }
const meta = []
for (const f of readdirSync(dir)) { const im = dec(f)
  for (const [name, ov] of Object.entries(sweep)) {
    const { _t, ...o } = ov
    const px = new Uint8ClampedArray(im.data); const T = Date.now()
    const svg = traceRgba(px, im.w, im.h, { ...withLook(DEFAULT_TRACE, look), ..._t }, (p, w, h, base) => vt.convertPixels(p, w, h, { ...base, ...o }))
    writeFileSync(`${out}/${f}__${name}.svg`, svg); meta.push({ f, name, bytes: svg.length, ms: Date.now() - T, paths: (svg.match(/<path/g) || []).length, w: im.w, h: im.h })
  } }
writeFileSync(`${out}/meta.json`, JSON.stringify(meta)); console.log('done', meta.length)
