// End-to-end check in real browsers. Needs Playwright (not a project dependency):
//   PLAYWRIGHT=/path/to/node_modules/ node e2e/e2e.mjs chromium|webkit
// Expects `npm run build` output served at http://localhost:4173 WITH the CSP from dist/_headers (see README), and fixtures from e2e/make-fixtures.py.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const require = createRequire(process.env.PLAYWRIGHT ?? process.cwd() + '/')
const { chromium, webkit } = require('playwright')
const which = process.argv[2] ?? 'chromium'
const FX = process.env.FIXTURES ?? '/tmp/hyg-fixtures'
const BASE = process.env.BASE ?? 'http://localhost:4173'
const browser = await ({ chromium, webkit }[which]).launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
const problems = [], reqs = []
page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
page.on('request', (r) => reqs.push(r))

await page.goto(BASE + '/')
const accept = await page.getAttribute('.drop-hit input[type=file]', 'accept')
assert.ok(accept.includes('.heic') && accept.includes('.pdf') && accept.includes('.mp4'), 'the picker offers the file kinds we can work with')
await page.setInputFiles('.drop-hit input[type=file]', ['exif.heic', 'plain.heic', 'alpha.png', 'anim.gif', 'photo.webp', 'photo.avif', 'clip.mp4'].map((f) => `${FX}/${f}`))
await page.waitForSelector('.sort') // photos and a video in one drop: ask what first, leave nothing out
assert.ok((await page.textContent('.sort')).includes('1 video'), 'the video is offered, not left out')
await page.click('.sort-card:has-text("photo")')
await page.waitForSelector('.fmt-groups')
await page.click('.file-pick')
assert.equal((await page.$$('.file-menu .file-opt')).length, 6, 'all the photos are in the menu')
await page.keyboard.press('Escape')
await page.waitForSelector('.stage .crop-stage img, .stage .canvas img', { timeout: 30000 }) // the file itself is shown before converting
assert.match(await page.textContent('.stage .stats'), /File size.*KB/, 'file facts are visible')
// images start converting on their own, with the best format already chosen
await page.waitForSelector('.dl-bar .btn-ink:not([disabled])', { timeout: 60000 }) // the Save button comes alive when every picture is done
await page.click('.file-pick')
await page.click('.file-menu .file-row:first-child .file-opt')
assert.match(await page.textContent('.stage .stats'), /File size.*KB/, 'facts follow the New view')
const details = await page.$$eval('.fact-list > div', (d) => d.map((x) => x.textContent))
assert.ok(details.some((d) => d.includes('Apple iPhone 16 Pro')), 'camera from EXIF')
assert.ok(details.some((d) => d.includes('12 Jun 2026, 18:42')), 'date from EXIF')
assert.ok(details.some((d) => d.includes('47.61° N, 122.33° W')), 'GPS from EXIF')
await page.click('.file-pick'); await page.click('.file-menu .file-row:nth-child(4) .file-opt')
assert.ok((await page.textContent('.panel')).includes('Only the first picture of the animation is kept'))
assert.equal((await page.$$('button:has-text("Download")')).length, 1, 'exactly one primary download button')
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=Download all')])
assert.match(dl.suggestedFilename(), /\.zip$/)
assert.equal(reqs.filter((r) => r.method() !== 'GET').length, 0, 'nothing is ever POSTed')
assert.equal(reqs.filter((r) => new URL(r.url()).origin !== new URL(BASE).origin).length, 0, 'no third-party requests')
assert.deepEqual(problems, [], 'no console errors (includes CSP violations)')
// Recent: remembered across a reload, previews only, convert again, remove, delete all
await page.waitForTimeout(800)
await page.reload()
await page.waitForSelector('.gal-item')
assert.ok((await page.$$('.gal-item')).length >= 6, 'recent list survives a reload')
assert.ok(await page.$('.gal-item img'), 'with previews')
const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.gal-item [title="Convert again"]')])
await chooser.setFiles(`${FX}/plain.heic`)
await page.waitForFunction(() => /KB/.test(document.querySelector('.stage .stats')?.textContent ?? ''), null, { timeout: 30000 })
assert.ok((await page.textContent('.stage h2')).endsWith('.jpg'), 'convert again applies the same target')
await page.goto(BASE + '/')
await page.waitForSelector('.gal-item')
const before = (await page.$$('.gal-item')).length
await page.click('.gal-item >> [title="Remove"] >> nth=0')
await page.waitForFunction((n) => document.querySelectorAll('.gal-item').length === n - 1, before)
await page.click('text=Delete all'); await page.click('text=Yes, delete')
await page.waitForFunction(() => !document.querySelector('.gal-item'))
console.log(which, 'ok')
await browser.close()
