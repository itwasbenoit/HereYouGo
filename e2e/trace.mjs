// Picture -> SVG on the photo workbench (the tracer runs in a worker as WebAssembly).
//   PLAYWRIGHT=/path/to/node_modules/ node e2e/trace.mjs chromium|webkit
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const require = createRequire(process.env.PLAYWRIGHT ?? process.cwd() + '/')
const { chromium, webkit, firefox } = require('playwright')
const FX = process.env.FIXTURES ?? '/tmp/hyg-fixtures'
const BASE = process.env.BASE ?? 'http://localhost:4173'
const browser = await ({ chromium, webkit, firefox }[process.argv[2] ?? 'chromium']).launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
const problems = []
page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
const shot = (n) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${n}.png` })
const save = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('.dl-bar .btn-ink')]); return [d.suggestedFilename(), readFileSync(await d.path(), 'utf8')] }

await page.goto(BASE + '/image-to-svg/')
await page.setInputFiles('.drop-hit input[type=file]', `${FX}/logo.png`)
await page.waitForSelector('[aria-label="What kind of picture"]', { timeout: 30000 })
await page.waitForFunction(() => { const b = document.querySelector('.dl-bar .btn-ink'); return b && !b.disabled }, null, { timeout: 60000 })
await shot('trace-logo')
let [name, svg] = await save()
assert.equal(name, 'logo.svg')
assert.match(svg, /<svg width="600" height="400" viewBox="0 0 600 400"/)
assert.ok((svg.match(/<path/g) ?? []).length >= 3, 'a few shapes')
assert.ok(!svg.includes('<script'))
const logoSize = svg.length

// another look redoes it
await page.click('[aria-label="What kind of picture"] button:has-text("B & W")')
await page.waitForFunction(() => { const b = document.querySelector('.dl-bar .btn-ink'); return b && !b.disabled }, null, { timeout: 60000 })
await shot('trace-bw')
;[, svg] = await save()
assert.ok(svg.length !== logoSize && /fill="#000000"/i.test(svg) && !/DC1E1E/i.test(svg), 'black and white')

// a see-through PNG with a soft shadow: no black halo, and the see-through stays
await page.goto(BASE + '/image-to-svg/')
await page.setInputFiles('.drop-hit input[type=file]', `${FX}/alpha-icon.png`)
await page.waitForSelector('[aria-label="What kind of picture"]', { timeout: 30000 })
await page.waitForFunction(() => { const b = document.querySelector('.dl-bar .btn-ink'); return b && !b.disabled }, null, { timeout: 60000 })
;[name, svg] = await save()
assert.equal(name, 'alpha-icon.svg')
assert.ok(!/fill="#0[0-3]0[0-3]0[0-3]"/i.test(svg), 'no black halo from the shadow')
assert.ok(/fill="#[0-9a-f]{6}"/i.test(svg) && (svg.match(/<path/g) ?? []).length <= 3, svg.slice(0, 300))
assert.deepEqual(problems, [])
console.log('trace ok', process.argv[2] ?? 'chromium')
await browser.close()
