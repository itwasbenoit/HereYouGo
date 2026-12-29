// Several pictures into ONE PDF or GIF, on the photo workbench. Same setup as e2e.mjs:
//   PLAYWRIGHT=/path/to/node_modules/ node e2e/combine.mjs chromium|webkit
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const require = createRequire(process.env.PLAYWRIGHT ?? process.cwd() + '/')
const { chromium, webkit } = require('playwright')
const FX = process.env.FIXTURES ?? '/tmp/hyg-fixtures'
const BASE = process.env.BASE ?? 'http://localhost:4173'
const browser = await ({ chromium, webkit }[process.argv[2] ?? 'chromium']).launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
const problems = []
page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
const shot = (n) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${n}.png` })
const saved = async (click) => { const [d] = await Promise.all([page.waitForEvent('download'), click()]); return [d.suggestedFilename(), readFileSync(await d.path())] }

await page.goto(BASE + '/')
await page.setInputFiles('.drop-hit input[type=file]', ['plain.jpg', 'exif.jpg', 'alpha.png'].map((f) => `${FX}/${f}`))
await page.waitForSelector('.fmt-groups')
const formats = await page.$$eval('.fmt-groups .seg-row button', (b) => b.map((x) => x.textContent.replace('Best', '')))
assert.deepEqual(formats.slice(-2), ['PDF', 'GIF'], `PDF and GIF sit next to JPG, PNG and WebP: ${formats}`)
assert.ok(!(await page.textContent('body')).includes('Put these pictures in one PDF'), 'the old link is gone')

// ---- PDF, in place: same stage, same crop tools
await page.click('.fmt-groups .seg-row button:has-text("PDF")')
await page.waitForSelector('.panel [aria-label="Order of the pictures"]')
await page.waitForFunction(() => { const b = document.querySelector('.dl-bar .btn-ink'); return b && !b.disabled && /Download PDF/.test(b.textContent) }, null, { timeout: 30000 })
assert.ok(await page.$('.stage .crop-stage, .stage .canvas img'), 'the picture and its crop tools stay on the stage')
await shot('pdf-edit')
// reorder: move the last picture to the front
await page.click('.order-item:last-child button[aria-label^="Move"]')
await page.waitForFunction(() => document.querySelector('.dl-bar .btn-ink')?.disabled === false, null, { timeout: 30000 })
await page.click('.stage-acts [aria-pressed=false]') // Result
await page.waitForSelector('.pgrid .pg', { timeout: 15000 }).catch(async (e) => { await shot('pdf-fail'); console.log(problems); throw e })
assert.equal((await page.$$('.pgrid .pg')).length, 3, 'one page per picture')
await shot('pdf-result')
const [pdfName, pdf] = await saved(() => page.click('.dl-bar .btn-ink'))
assert.match(pdfName, /\.pdf$/); assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')

// ---- GIF: starts on the button
await page.click('.fmt-groups .seg-row button:has-text("GIF")')
await page.waitForSelector('.dl-bar .btn-ink:has-text("Make GIF")')
await shot('gif-panel')
await page.click('.dl-bar .btn-ink')
await page.waitForSelector('.dl-bar .btn-ink:has-text("Download GIF")', { timeout: 60000 })
await page.waitForSelector('.gif-result img')
await shot('gif-result')
const [gifName, gif] = await saved(() => page.click('.dl-bar .btn-ink'))
assert.match(gifName, /\.gif$/); assert.equal(gif.subarray(0, 6).toString(), 'GIF89a')
// changing something marks it out of date
await page.click('.panel button:has-text("Fill")')
await page.waitForSelector('.dl-bar .btn-ink:has-text("Make GIF")')

// ---- back to a single format: the photo bench is back, no PDF or GIF left behind
await page.click('.fmt-groups .seg-row button:has-text("JPG")')
await page.waitForFunction(() => /Download/.test(document.querySelector('.dl-bar .btn-ink')?.textContent ?? '') && !document.querySelector('.order'), null, { timeout: 30000 })

// ---- a tool page opens with PDF already picked
await page.goto(BASE + '/images-to-pdf/')
await page.setInputFiles('.drop-hit input[type=file]', ['plain.jpg', 'exif.jpg'].map((f) => `${FX}/${f}`))
await page.waitForFunction(() => /Download PDF/.test(document.querySelector('.dl-bar .btn-ink')?.textContent ?? ''), null, { timeout: 30000 })

assert.deepEqual(problems, [], 'no console errors or CSP violations')
await browser.close()
console.log('combine: ok')
