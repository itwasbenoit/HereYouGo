// SVG in, PNG/JPG out: icon with no pixel size (viewBox only), and one with an external image reference.
//   PLAYWRIGHT=/path/to/node_modules/ node e2e/svg.mjs chromium|webkit
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const require = createRequire(process.env.PLAYWRIGHT ?? process.cwd() + '/')
const { chromium, webkit, firefox } = require('playwright')
const FX = process.env.FIXTURES ?? '/tmp/hyg-fixtures'
const BASE = process.env.BASE ?? 'http://localhost:4173'
mkdirSync(FX, { recursive: true })
writeFileSync(`${FX}/icon.svg`, '<?xml version="1.0"?>\n<!-- made by hand -->\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12"><rect width="12" height="12" fill="#e11"/></svg>')
const browser = await ({ chromium, webkit, firefox }[process.argv[2] ?? 'chromium']).launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
const problems = []
page.on('pageerror', (e) => problems.push(e.message))

await page.goto(BASE + '/svg-to-png/')
await page.setInputFiles('.drop-hit input[type=file]', `${FX}/icon.svg`)
await page.waitForSelector('.dl-bar .btn-ink:not([disabled])', { timeout: 30000 })
const [d] = await Promise.all([page.waitForEvent('download'), page.click('.dl-bar .btn-ink')])
const png = readFileSync(await d.path())
assert.match(d.suggestedFilename(), /^icon\.png$/)
assert.equal(png.subarray(1, 4).toString(), 'PNG')
assert.equal(png.readUInt32BE(16), 1024, 'a 24 px icon is drawn 1024 wide')
assert.equal(png.readUInt32BE(20), 512)

// optimize: same artwork, smaller file, no scripts
writeFileSync(`${FX}/messy.svg`, `<?xml version="1.0"?>\n<!-- Generator: Illustrator -->\n<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><metadata>junk junk junk</metadata><script>alert(1)</script><path d="M 10.123456 10.000000 L 20.987654 10.000000 L 20.987654 20.000000 Z" fill="#FF0000"/></svg>`)
await page.goto(BASE + '/optimize-svg/')
await page.setInputFiles('.drop-hit input[type=file]', `${FX}/messy.svg`)
await page.waitForSelector('[aria-label="Digits kept after the point"]', { timeout: 30000 })
await page.waitForFunction(() => { const b = document.querySelector('.dl-bar .btn-ink'); return b && !b.disabled }, null, { timeout: 30000 })
const [d2] = await Promise.all([page.waitForEvent('download'), page.click('.dl-bar .btn-ink')])
const opt = readFileSync(await d2.path(), 'utf8')
assert.equal(d2.suggestedFilename(), 'messy.svg')
assert.ok(opt.length < 250 && opt.includes('viewBox="0 0 48 48"') && !/script|Generator|metadata/.test(opt), opt)
assert.deepEqual(problems, [])
console.log('svg ok', process.argv[2] ?? 'chromium')
await browser.close()
