// The smart edits (remove or blur the background, make bigger) inside the normal photo flow, in a real browser,
// with the real model downloads (from our own site).
//   npm run build && node e2e/serve.mjs 4191 &
//   PLAYWRIGHT=/path/to/node_modules/ BASE=http://localhost:4191 FIXTURES=/tmp/ai-fx node e2e/ai.mjs chromium|webkit
// FIXTURES needs photo.jpg (any photo with a clear subject) and small.jpg (a small, soft picture).
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const require = createRequire(process.env.PLAYWRIGHT ?? process.cwd() + '/')
const { chromium, webkit } = require('playwright')
const which = process.argv[2] ?? 'chromium'
const FX = process.env.FIXTURES ?? '/tmp/ai-fx'
const BASE = process.env.BASE ?? 'http://localhost:4191'
const OUT = process.env.OUT ?? '/tmp/ai-out'
fs.mkdirSync(OUT, { recursive: true })
// A persistent profile: WebKit forgets Cache Storage between pages in a throwaway context, and "saved on the device" is what we check.
const ctx = await ({ chromium, webkit }[which]).launchPersistentContext(`${OUT}/profile-${which}-${Date.now()}`, { viewport: { width: 1280, height: 900 }, acceptDownloads: true })
const page = ctx.pages()[0] ?? (await ctx.newPage())
const problems = [], reqs = []
page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
page.on('request', (r) => reqs.push(r))
const t0 = Date.now(); const lap = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`)
const scaleToTrack = (s) => (s <= 1 ? (s - 0.1) / 0.9 : 1 + ((s - 1) / 3) * 0.6)
const png = (file) => { const b = fs.readFileSync(file); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), colour: b[25] } } // colour type 6 = with see-through
const save = async (name, label) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(`.dl-bar button:has-text("${label}")`)]); await d.saveAs(`${OUT}/${which}-${name}`); return d.suggestedFilename() }
const radio = (group, label) => page.click(`.panel [role=radiogroup][aria-label="${group}"] button:has-text("${label}")`)
const ready = (label) => page.waitForSelector(`.dl-bar button:has-text("${label}"):not([disabled])`, { timeout: 240000 })

// ---- from the home page: drop a picture, switch on "Remove" ----
await page.goto(BASE + '/')
console.log('isolated:', await page.evaluate(() => crossOriginIsolated))
await page.setInputFiles('.drop-hit input[type=file]', `${FX}/photo.jpg`)
await page.waitForSelector('.panel .step[aria-label="Background"]')
await radio('Background', 'Remove')
await page.waitForSelector('.canvas-busy'); lap('started: ' + (await page.textContent('.canvas-busy')))
await page.waitForSelector('.dl-bar button:has-text("Download"):not([disabled])', { timeout: 240000 }); lap('cutout done')
assert.doesNotMatch(await page.textContent('.dl-bar'), /JPG/, 'a see-through result is never offered as a JPG')
await page.click('.panel [role=radiogroup][aria-label="Each picture"] button:has-text("PNG")')
await ready('Download PNG')
await page.screenshot({ path: `${OUT}/${which}-cutout.png` })
assert.equal(await save('cutout.png', 'Download PNG'), 'photo-nobg.png')
assert.equal(png(`${OUT}/${which}-cutout.png`).colour, 6)
assert.equal(png(`${OUT}/${which}-cutout.png`).w, 800)

// crop works on the result with no new model run
const models = () => reqs.filter((r) => /\/models\//.test(r.url())).length
const before = models()
const webp = page.locator('.panel [role=radiogroup][aria-label="Each picture"] button:has-text("WebP")')
if (await webp.isEnabled()) { await webp.click(); await ready('Download WebP') } else await page.click('.panel [role=radiogroup][aria-label="Each picture"] button:has-text("JPG")'), await ready('Download JPG') // WebKit cannot make WebP
assert.equal(models(), before, 'changing the format does not fetch a model again')
await radio('Background', 'Blur')
await ready('Download'); await page.waitForTimeout(500)
await page.screenshot({ path: `${OUT}/${which}-blur.png` })
await radio('Background', 'Keep')

// ---- make bigger: the Size slider, past "Original" ----
const slide = async (u) => { await page.$eval('.size-fld input[type=range]', (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) }, u) }
await page.goto(BASE + '/')
await page.setInputFiles('.drop-hit input[type=file]', `${FX}/small.jpg`)
await page.waitForSelector('.size-fld input[type=range]')
assert.ok(+(await page.getAttribute('.size-fld input[type=range]', 'max')) >= 1.6, 'a small picture can go to 4x')
await slide(1.2) // 2x
await page.waitForSelector('.canvas-busy'); lap('enlarging: ' + (await page.textContent('.canvas-busy')))
await page.waitForFunction(() => /400 × 300/.test(document.querySelector('.stage .stats')?.textContent ?? ''), null, { timeout: 240000 }); lap('2x done')
await slide(1.6) // 4x
await page.waitForFunction(() => /800 × 600/.test(document.querySelector('.stage .stats')?.textContent ?? ''), null, { timeout: 240000 }); lap('4x done')
await page.click('.panel [role=radiogroup][aria-label="Each picture"] button:has-text("PNG")')
await ready('Download PNG')
assert.equal(await save('4x.png', 'Download PNG'), 'small-bigger.png')
assert.equal(png(`${OUT}/${which}-4x.png`).w, 800)
await slide(scaleToTrack(3)) // 3x: made 4x, then brought down to 600
await page.waitForFunction(() => /600 × 450/.test(document.querySelector('.stage .stats')?.textContent ?? ''), null, { timeout: 240000 }); lap('3x done')

// ---- the old addresses are the same screen with the edit already on ----
await page.goto(BASE + '/remove-background/')
await page.setInputFiles('.drop-hit input[type=file]', `${FX}/photo.jpg`)
await page.waitForSelector('.dl-bar button:has-text("Download"):not([disabled])', { timeout: 240000 }); lap('/remove-background/ (model saved on the device) done with no click')
assert.match(await page.textContent('.stage h2'), /-nobg\./)
await page.goto(BASE + '/upscale-image/')
await page.setInputFiles('.drop-hit input[type=file]', `${FX}/small.jpg`)
assert.match(await page.textContent('.size-fld'), /200%/, 'the preset starts the Size slider at 2x')
await page.waitForFunction(() => /400 × 300/.test(document.querySelector('.stage .stats')?.textContent ?? ''), null, { timeout: 240000 })

// ---- the promises ----
assert.equal(reqs.filter((r) => r.method() !== 'GET').length, 0, 'nothing is ever POSTed')
const outside = reqs.filter((r) => new URL(r.url()).origin !== new URL(BASE).origin && !/^(blob|data):/.test(r.url()))
assert.equal(outside.length, 0, 'no third-party request at all: ' + outside.map((r) => r.url().slice(0, 60)))
assert.equal(models(), 5, 'each model came once (4 parts + 1 part): ' + reqs.filter((r) => /\/models\//.test(r.url())).map((r) => r.url().split('/models/')[1]))
assert.deepEqual(problems, [], 'no console errors (includes CSP violations)')
console.log('ok', which)
await ctx.close()
