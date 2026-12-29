// Share images (1200 × 630): one for the home page and one per tool, in public/og/. Run when tools or the brand change:
//   PLAYWRIGHT=/path/to/node_modules/ node scripts/make-og.mjs [slug]
// Needs Playwright (not a project dependency, like the e2e scripts). Flat colours, so the PNGs stay small.
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { liveTools } from '../src/tools/registry.ts'

const require = createRequire(process.env.PLAYWRIGHT ?? process.cwd() + '/')
const { chromium } = require('playwright')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// inlined, so the page needs no file access of its own
const font = (pkg, file) => `data:font/woff2;base64,${readFileSync(path.join(root, 'node_modules/@fontsource-variable', pkg, 'files', file)).toString('base64')}`
const out = path.join(root, 'public/og')
mkdirSync(out, { recursive: true })

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const MARK = `<svg width="46" height="46" viewBox="0 0 40 40" fill="none" stroke="#1d1b17" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 5v18m-7-7 7 7 7-7"/><path d="M6 25v6a3 3 0 0 0 3 3h22a3 3 0 0 0 3-3v-6"/></svg>`
const ROWS = [['Uploads', 'None'], ['Account', 'No'], ['Watermarks', 'None'], ['Ads', 'None']]

const page = ({ head, size, sub }) => `<!doctype html><meta charset=utf-8><style>
@font-face{font-family:B;src:url(${font('bricolage-grotesque', 'bricolage-grotesque-latin-wght-normal.woff2')});font-weight:200 800}
@font-face{font-family:H;src:url(${font('hanken-grotesk', 'hanken-grotesk-latin-wght-normal.woff2')});font-weight:100 900}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:#ffcf3f;color:#1d1b17;font:600 30px/1.3 H;overflow:hidden;position:relative}
.left{position:absolute;left:72px;top:58px;bottom:58px;width:700px;display:flex;flex-direction:column;justify-content:space-between;align-items:flex-start}
.logo{display:flex;align-items:center;gap:16px;margin-bottom:10px;font:800 40px B;letter-spacing:-.02em}
.mark{width:68px;height:68px;border-radius:20px;border:4px solid #1d1b17;background:#ffcf3f;display:grid;place-items:center}
h1{width:100%;font:800 ${size}px/.98 B;letter-spacing:-.04em;text-wrap:balance}
h1 em{display:block;white-space:nowrap;font-style:normal;margin-top:.14em}
.pill{display:inline-flex;align-items:center;gap:12px;background:#1d1b17;color:#fff;border-radius:99px;padding:12px 26px;font-weight:800;font-size:27px}
.pill:before{content:"";width:16px;height:16px;border-radius:50%;background:#5be08a}
.slip{position:absolute;right:78px;top:60px;width:352px;transform:rotate(3.2deg);filter:drop-shadow(0 22px 26px rgba(80,50,0,.28))}
.paper{background:#fff;padding:34px 32px 62px;--z:16px;
 -webkit-mask:linear-gradient(#000 0 0) top/100% calc(100% - var(--z)) no-repeat,conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/calc(var(--z)*2) var(--z) repeat-x;
 mask:linear-gradient(#000 0 0) top/100% calc(100% - var(--z)) no-repeat,conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/calc(var(--z)*2) var(--z) repeat-x}
.paper h2{font:800 38px B;text-align:center;letter-spacing:-.02em}
.paper p{text-align:center;color:#6b6659;font-size:20px;margin:2px 0 18px}
.ln{display:flex;justify-content:space-between;align-items:baseline;border-bottom:2px dashed #e6e0d2;padding:11px 0;font-size:24px}.ln b{font:800 24px B}
.tot{display:flex;justify-content:space-between;align-items:baseline;border-top:4px solid #1d1b17;margin-top:14px;padding-top:12px}.tot span{font:800 28px B}.tot b{font:800 60px/1 B;letter-spacing:-.03em}
</style>
<div class=left><div class=logo><span class=mark>${MARK}</span>HereYouGo</div>
<h1>${head}<em>Here you go.</em></h1>
<span class=pill>${sub}</span></div>
<div class=slip><div class=paper><h2>HereYouGo</h2><p>Your receipt</p>${ROWS.map(([k, v]) => `<div class=ln><span>${k}</span><b>${v}</b></div>`).join('')}<div class=tot><span>You pay</span><b>Free</b></div></div></div>`

const jobs = [
  { file: 'home', head: esc("That HEIC your email won't take?"), size: 80, sub: 'Your files stay on your device' },
  ...liveTools().map((t) => ({ file: t.slug, head: esc(t.h1), size: t.h1.length <= 12 ? 108 : t.h1.length <= 16 ? 100 : t.h1.length <= 24 ? 90 : 76, sub: 'Runs on your device. No upload.' })),
]
const only = process.argv[2]
const browser = await chromium.launch()
const p = await browser.newPage({ viewport: { width: 1200, height: 630 } })
for (const j of jobs.filter((x) => !only || x.file === only)) {
  await p.setContent(page(j)); await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: path.join(out, `${j.file}.png`) })
  console.log('og', j.file)
}
await browser.close()
// Flat colours: a 128-colour palette looks identical and is a third of the size (needs python3 + Pillow; skipped without).
try {
  execFileSync('python3', ['-c', `import glob,sys\nfrom PIL import Image\nfor f in glob.glob(sys.argv[1]+'/*.png'):\n  Image.open(f).convert('RGB').quantize(colors=128,method=Image.Quantize.FASTOCTREE,dither=Image.Dither.NONE).save(f,optimize=True)`, out])
} catch { console.log('(not optimised: python3 with Pillow not found)') }
