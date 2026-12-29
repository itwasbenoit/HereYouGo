// Video to GIF in real browsers. Needs Playwright (not a project dependency) and ffmpeg for the test clip:
//   PLAYWRIGHT=/path/to/node_modules/ node e2e/gif.mjs chromium|webkit
// Serves dist/ itself with the CSP from dist/_headers, so a blocked request or worker shows up as a failure.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
const require = createRequire(process.env.PLAYWRIGHT ?? process.cwd() + '/')
const { chromium, webkit } = require('playwright')
const which = process.argv[2] ?? 'chromium'
const DIST = path.resolve('dist')
const clip = '/tmp/hyg-gif-clip.mp4'
if (!fs.existsSync(clip)) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip])

const csp = /Content-Security-Policy: (.*)/.exec(fs.readFileSync(path.join(DIST, '_headers'), 'utf8'))[1]
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.wasm': 'application/wasm', '.woff2': 'font/woff2' }
const server = http.createServer((q, r) => {
  let f = path.join(DIST, decodeURIComponent(q.url.split('?')[0]))
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html')
  if (!fs.existsSync(f)) f = path.join(DIST, 'index.html')
  r.writeHead(200, { 'content-type': MIME[path.extname(f)] ?? 'application/octet-stream', 'content-security-policy': csp })
  fs.createReadStream(f).pipe(r)
}).listen(0)
const BASE = `http://localhost:${server.address().port}`

const browser = await { chromium, webkit }[which].launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
const problems = [], reqs = []
page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
page.on('request', (r) => reqs.push(r))

const gifFacts = () => page.evaluate(async () => {
  const src = document.querySelector('.stage .canvas img')?.src
  if (!src) return null
  const b = new Uint8Array(await (await fetch(src)).arrayBuffer())
  return { head: String.fromCharCode(...b.subarray(0, 6)), w: b[6] | (b[7] << 8), h: b[8] | (b[9] << 8), bytes: b.length }
})

await page.goto(BASE + '/mp4-to-gif/')
assert.match(await page.textContent('h1'), /MP4 to GIF/)
await page.setInputFiles('.drop-hit input[type=file]', clip)
await page.waitForSelector('.stage .canvas img', { timeout: 60000 })
await page.waitForFunction(() => /Download GIF/.test(document.querySelector('.btn-ink.block')?.textContent ?? '') && !document.querySelector('.btn-ink.block').disabled, null, { timeout: 60000 })
let g = await gifFacts()
assert.equal(g.head, 'GIF89a'); assert.equal(g.w, 480); assert.equal(g.h, 270)
assert.match(await page.textContent('.stage .stats'), /FormatGIF.*480 × 270.*Length/)

// crop to a square: the GIF is square
await page.click('.seg[aria-label=View] button:has-text("Edit")')
await page.waitForSelector('.cropper .crop-box', { timeout: 30000 })
await page.click('.seg-c button:has-text("1:1")')
await page.waitForFunction(() => /Making|Updating/.test(document.querySelector('.btn-ink.block')?.textContent ?? ''), null, { timeout: 10000 })
await page.waitForFunction(() => /Download GIF/.test(document.querySelector('.btn-ink.block')?.textContent ?? ''), null, { timeout: 60000 })
await page.click('.seg[aria-label=View] button:has-text("Result")')
await page.waitForSelector('.stage .canvas img')
const sq = await gifFacts()
assert.equal(sq.w, sq.h, `cropped GIF is square (${sq.w} x ${sq.h})`); assert.equal(sq.w, 480)
// turn it a quarter: the cropped square stays square, and a turned wide video becomes tall
await page.click('.seg[aria-label=View] button:has-text("Edit")')
await page.waitForSelector('.cropper .crop-box')
await page.click('.crop-tools button[title="Turn right"]')
await page.click('.crop-tools button[title="Undo all changes"]')
await page.click('.crop-tools button[title="Turn right"]')
await page.waitForFunction(() => /Making|Updating/.test(document.querySelector('.btn-ink.block')?.textContent ?? ''), null, { timeout: 10000 })
await page.waitForFunction(() => /Download GIF/.test(document.querySelector('.btn-ink.block')?.textContent ?? ''), null, { timeout: 60000 })
await page.click('.seg[aria-label=View] button:has-text("Result")')
const tall = await gifFacts()
assert.ok(tall.h > tall.w, `turned GIF is tall (${tall.w} x ${tall.h})`)
await page.click('.seg[aria-label=View] button:has-text("Edit")')
await page.click('.crop-tools button[title="Undo all changes"]')
await page.waitForFunction(() => /Making|Updating/.test(document.querySelector('.btn-ink.block')?.textContent ?? ''), null, { timeout: 10000 })
await page.waitForFunction(() => /Download GIF/.test(document.querySelector('.btn-ink.block')?.textContent ?? ''), null, { timeout: 60000 })
await page.click('.seg[aria-label=View] button:has-text("Result")')

// a starting point changes the size
await page.click('.presets button:has-text("Small")')
await page.waitForFunction(() => /Making|Updating/.test(document.querySelector('.btn-ink.block')?.textContent ?? ''))
await page.waitForFunction(() => /Download GIF/.test(document.querySelector('.btn-ink.block')?.textContent ?? ''), null, { timeout: 60000 })
const small = await gifFacts()
assert.equal(small.w, 320); assert.ok(small.bytes < g.bytes, `small (${small.bytes}) is smaller than balanced (${g.bytes})`)

// play once: no loop block
await page.click('.seg-c[aria-label=Repeat] button:has-text("Once")')
await page.waitForFunction(() => /Making|Updating/.test(document.querySelector('.btn-ink.block')?.textContent ?? ''))
await page.waitForFunction(() => /Download GIF/.test(document.querySelector('.btn-ink.block')?.textContent ?? ''), null, { timeout: 60000 })
const once = await page.evaluate(async () => new TextDecoder('latin1').decode(new Uint8Array(await (await fetch(document.querySelector('.stage .canvas img').src)).arrayBuffer())).includes('NETSCAPE'))
assert.equal(once, false, 'no loop extension when played once')

const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.btn-ink.block')])
assert.match(dl.suggestedFilename(), /\.gif$/)
await page.screenshot({ path: `/tmp/hyg-gif-${which}.png`, fullPage: true })

// the home page opens the same workbench when only a video is dropped
await page.goto(BASE + '/')
await page.setInputFiles('.drop-hit input[type=file]', clip)
await page.waitForSelector('.stage video', { timeout: 30000 })

assert.deepEqual(problems, [], 'no console errors or CSP violations')
const bad = reqs.filter((r) => r.method() !== 'GET' || !r.url().startsWith(BASE) && !r.url().startsWith('blob:') && !r.url().startsWith('data:'))
assert.deepEqual(bad.map((r) => r.method() + ' ' + r.url()), [], 'only same-origin GETs')
console.log(which, 'ok', JSON.stringify({ balanced: g.bytes, small: small.bytes }))
await browser.close(); server.close()
