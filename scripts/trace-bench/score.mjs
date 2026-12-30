// Score SVGs against the source pictures in Chromium. usage: node score.mjs outdir
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
const require = createRequire(process.env.PLAYWRIGHT)
const { chromium } = require('playwright')
const out = process.argv[2]; const meta = JSON.parse(readFileSync(`${out}/meta.json`, 'utf8'))
const b = await chromium.launch(); const page = await b.newPage(); await page.setContent('<body></body>')
const srcCache = new Map()
for (const m of meta) {
  const svg = readFileSync(`${out}/${m.f}__${m.name}.svg`, 'utf8')
  const src = srcCache.get(m.f) ?? readFileSync(`${process.env.CORPUS ?? '' + (process.env.BENCH ?? '/tmp/bench') + '/corpus'}/${m.f}`).toString('base64')
  srcCache.set(m.f, src)
  const r = await page.evaluate(async ([svg, src, f]) => {
    const load = async (url) => { const im = new Image(); im.src = url; await im.decode(); return im }
    const A = await load(`data:image/${f.endsWith('.png') ? 'png' : 'jpeg'};base64,${src}`)
    let O; try { O = await load(URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))) } catch { return { fail: 1 } }
    const W = A.naturalWidth, H = A.naturalHeight
    const px = (im) => { const c = new OffscreenCanvas(W, H), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(im, 0, 0, W, H); return x.getImageData(0, 0, W, H).data }
    const a = px(A), o = px(O)
    let se = 0, ae = 0; const ga = new Float32Array(W * H), go = new Float32Array(W * H)
    for (let i = 0, j = 0; i < a.length; i += 4, j++) { const dr = a[i] - o[i], dg = a[i + 1] - o[i + 1], db = a[i + 2] - o[i + 2]; se += dr * dr + dg * dg + db * db; ae += Math.abs(dr) + Math.abs(dg) + Math.abs(db); ga[j] = .299 * a[i] + .587 * a[i + 1] + .114 * a[i + 2]; go[j] = .299 * o[i] + .587 * o[i + 1] + .114 * o[i + 2] }
    const mse = se / (W * H * 3), psnr = 10 * Math.log10(255 * 255 / Math.max(mse, 1e-9))
    // SSIM on 8x8 blocks (stride 4), grayscale
    let ss = 0, n = 0; const C1 = 6.5025, C2 = 58.5225
    for (let y = 0; y + 8 <= H; y += 4) for (let x = 0; x + 8 <= W; x += 4) {
      let ma = 0, mo = 0; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { ma += ga[(y + j) * W + x + i]; mo += go[(y + j) * W + x + i] } ma /= 64; mo /= 64
      let va = 0, vo = 0, cv = 0; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const p = ga[(y + j) * W + x + i] - ma, q = go[(y + j) * W + x + i] - mo; va += p * p; vo += q * q; cv += p * q } va /= 63; vo /= 63; cv /= 63
      ss += ((2 * ma * mo + C1) * (2 * cv + C2)) / ((ma * ma + mo * mo + C1) * (va + vo + C2)); n++
    }
    return { psnr, ssim: ss / n, mae: ae / (W * H * 3) }
  }, [svg, src, m.f])
  Object.assign(m, r)
}
writeFileSync(`${out}/scores.json`, JSON.stringify(meta))
await b.close(); console.log('scored', meta.length)
