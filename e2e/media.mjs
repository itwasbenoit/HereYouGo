// Video and sound conversion in real browsers. Needs Playwright (not a project dependency), ffmpeg and ffprobe:
//   PLAYWRIGHT=/path/to/node_modules/ node e2e/media.mjs chromium|webkit
// Serves dist/ itself with the CSP from dist/_headers, so a blocked request, worker or WASM module shows up as a failure.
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
const clip = '/tmp/hyg-media-clip.mp4'
const big = '/tmp/hyg-media-4k.mp4'
if (!fs.existsSync(clip)) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=6', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip])
if (which === 'chromium' && !fs.existsSync(big)) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=3840x2160:r=30:d=90', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=90', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', big])
const wav = '/tmp/hyg-media-sound.wav'
if (!fs.existsSync(wav)) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=523:duration=4', wav])
const probe = (f) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', f]).toString())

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
const problems = [], reqs = []
async function fresh(init) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  page.on('request', (r) => reqs.push(r))
  if (init) await page.addInitScript(init)
  return page
}
// "ready" is a Download button that is on and no spinner.
const ready = (page, what = 'Download') => page.waitForFunction((w) => { const b = document.querySelector('.dl-bar .btn-ink'); return !!b && b.textContent.startsWith(w) && !b.disabled && !document.querySelector('.dl-bar .dl-wait') }, what, { timeout: 180000 })
// Converting is slow work: it starts when the button is pressed, never while you are still choosing.
const convert = async (page) => {
  await page.waitForFunction(() => /^(Convert to|Save)/.test(document.querySelector('.dl-bar .btn-ink')?.textContent ?? '') && !document.querySelector('.dl-bar .btn-ink').disabled, null, { timeout: 60000 })
  await page.click('.dl-bar .btn-ink')
  await ready(page)
}
async function save(page, to) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.dl-bar .btn-ink')])
  await dl.saveAs(to); return dl.suggestedFilename()
}

// ---- MP4 to MP3 (a tool page with its starting choice) ----
let page = await fresh()
await page.goto(BASE + '/mp4-to-mp3/')
assert.match(await page.textContent('h1'), /MP4 to MP3/)
await page.setInputFiles('.drop-hit input[type=file]', clip)
await page.waitForFunction(() => /^Convert to MP3/.test(document.querySelector('.dl-bar .btn-ink')?.textContent ?? ''), null, { timeout: 30000 })
await page.waitForTimeout(1500)
assert.ok(!(await page.$('.dl-bar .dl-wait')), 'nothing runs until the button is pressed')
await convert(page)
assert.match(await page.textContent('.dl-bar'), /Download MP3/)
let name = await save(page, '/tmp/hyg-out.mp3')
assert.equal(name, 'hyg-media-clip.mp3')
let p = probe('/tmp/hyg-out.mp3')
assert.equal(p.streams.length, 1); assert.equal(p.streams[0].codec_name, 'mp3')
assert.ok(Math.abs(+p.format.duration - 6) < 0.3, `mp3 is about 6 s (${p.format.duration})`)

// trim to the first half with the keyboard, and take it as M4A: the sound is copied, not re-encoded
await page.click('.seg-row[aria-label$=format] button:has-text("M4A")')
await convert(page)
await page.screenshot({ path: `/tmp/hyg-media-${which}-audio.png`, fullPage: true })
name = await save(page, '/tmp/hyg-out.m4a')
assert.equal(name, 'hyg-media-clip.m4a')
p = probe('/tmp/hyg-out.m4a')
assert.equal(p.streams.length, 1); assert.equal(p.streams[0].codec_name, 'aac')
await page.close()

// ---- compress video: a smaller picture, no sound ----
page = await fresh()
await page.goto(BASE + '/compress-video/')
await page.setInputFiles('.drop-hit input[type=file]', clip)
await page.waitForSelector('.stage video', { timeout: 30000 })
await page.focus('input[aria-label=Resolution]')
await page.keyboard.press('End'); await page.keyboard.press('ArrowLeft') // 720p is the source: one stop down is 480p
assert.match(await page.textContent('.panel'), /Resolution\s*480p\s*854 × 480/)
await page.click('.seg-c[aria-label=Sound] button:has-text("Remove")')
await convert(page)
assert.match(await page.textContent('.stage .stats'), /854 × 480/)
await page.screenshot({ path: `/tmp/hyg-media-${which}-video.png`, fullPage: true })
name = await save(page, '/tmp/hyg-out.mp4')
assert.equal(name, 'hyg-media-clip.mp4')
p = probe('/tmp/hyg-out.mp4')
const v = p.streams.find((s) => s.codec_type === 'video')
assert.equal(v.codec_name, 'h264'); assert.equal(v.width, 854); assert.equal(v.height, 480)
assert.ok(!p.streams.some((s) => s.codec_type === 'audio'), 'no sound')
assert.ok(Math.abs(+p.format.duration - 6) < 0.3)
// crop to a square and turn it: the video is drawn again at the new shape (like the GIF tool)
await page.click('.seg[aria-label=View] button:has-text("Edit")')
await page.waitForSelector('.cropper .crop-box', { timeout: 30000 })
await page.click('.seg-c button:has-text("1:1")')
await convert(page)
await page.click('.seg[aria-label=View] button:has-text("Result")')
assert.match(await page.textContent('.stage .stats'), /480 × 480/)
assert.ok(!(await page.$('.seg-c[aria-label=Quality] button:has-text("Keep")')), 'a cropped video cannot be copied as it is')
await save(page, '/tmp/hyg-crop.mp4')
p = probe('/tmp/hyg-crop.mp4')
const sq = p.streams.find((s) => s.codec_type === 'video')
assert.equal(sq.width, sq.height, `square (${sq.width} x ${sq.height})`); assert.equal(sq.height, 480)
await page.click('.seg[aria-label=View] button:has-text("Edit")')
await page.click('.crop-tools button[title="Turn right"]')
await convert(page)
await page.click('.seg[aria-label=View] button:has-text("Result")')
await save(page, '/tmp/hyg-turn.mp4')
const tall = probe('/tmp/hyg-turn.mp4').streams.find((s) => s.codec_type === 'video')
assert.ok(tall.height >= tall.width, `turned (${tall.width} x ${tall.height})`)
await page.click('.seg[aria-label=View] button:has-text("Edit")')
await page.click('.crop-tools button[title="Undo all changes"]')
await convert(page)

// a changed setting makes a new result, and the Download button waits for it
await page.click('.seg-c[aria-label=Quality] button:has-text("High")')
assert.match(await page.textContent('.dl-bar .btn-ink'), /^Convert to MP4/)
await convert(page)
// GIF is another format of the same screen: the pills at the end of the panel switch workbench, and back
await page.click('.seg-row[aria-label$=format] button:has-text("GIF")')
await page.waitForSelector('.seg-row[aria-label$=format] button[aria-checked=true]:has-text("GIF")', { timeout: 30000 })
await page.waitForFunction(() => /^Make GIF/.test(document.querySelector('.dl-bar .btn-ink')?.textContent ?? '') && !document.querySelector('.dl-bar .btn-ink').disabled, null, { timeout: 30000 })
await page.click('.dl-bar .btn-ink')
await ready(page)
assert.match(await page.textContent('.dl-bar .btn-ink'), /Download GIF/)
await page.click('.seg-row[aria-label$=format] button:has-text("MP4")')
await page.waitForSelector('.seg-row[aria-label$=format] button[aria-checked=true]:has-text("MP4")', { timeout: 30000 })
await page.close()

// ---- a sound file on its own: WAV to MP3 ----
page = await fresh()
await page.goto(BASE + '/wav-to-mp3/')
await page.setInputFiles('.drop-hit input[type=file]', wav)
await convert(page)
assert.ok(!(await page.$('.canvas video')), 'a sound has no picture')
assert.ok(!(await page.$('.seg-row[aria-label$=format] button:has-text("MP4")')), 'a sound cannot become a video')
await save(page, '/tmp/hyg-out2.mp3')
p = probe('/tmp/hyg-out2.mp3')
assert.equal(p.streams[0].codec_name, 'mp3'); assert.ok(Math.abs(+p.format.duration - 4) < 0.3)
assert.ok(fs.statSync('/tmp/hyg-out2.mp3').size < fs.statSync(wav).size / 3, 'much smaller than the WAV')
await page.close()

// ---- the home page opens a dropped video straight into its workbench: preview, edit, format last ----
page = await fresh()
await page.goto(BASE + '/')
await page.setInputFiles('.drop-hit input[type=file]', clip)
await page.waitForSelector('.seg-row[aria-label$=format]', { timeout: 30000 })
assert.ok(!(await page.$('.chips, .chip')), 'no list of choices first')
const fmts = await page.$$eval('.seg-row[aria-label$=format] button', (b) => b.map((x) => x.textContent))
assert.deepEqual(fmts, ['MP4', 'WebM', 'GIF', 'MP3', 'M4A', 'WAV'])
assert.equal((await page.$$('.seg-row[aria-label$=format] button[aria-checked=true]')).length, 1, 'one format on across both rows')
const steps = await page.$$eval('.panel .step h3', (h) => h.map((x) => x.textContent.trim()))
assert.equal(steps.at(-1), 'Format')
await page.screenshot({ path: `/tmp/hyg-media-${which}-home.png`, fullPage: true })
await page.close()

// ---- a big result goes straight to a file the person picked (stubbed here with the browser's private file system) ----
if (which === 'chromium') {
  page = await fresh(() => {
    window.__picked = []
    window.showSaveFilePicker = async (o) => { const root = await navigator.storage.getDirectory(); const h = await root.getFileHandle(o.suggestedName, { create: true }); window.__picked.push(o.suggestedName); return h }
  })
  await page.goto(BASE + '/compress-video/')
  await page.setInputFiles('.drop-hit input[type=file]', big)
  // 90 s of 4K is slow work: nothing starts until the button is pressed
  await page.waitForFunction(() => /^Convert to/.test(document.querySelector('.dl-bar .btn-ink')?.textContent ?? ''), null, { timeout: 30000 })
  await page.waitForSelector('.dl-bar .dl-wait', { state: 'detached', timeout: 30000 }) // the file is still being read for a moment
  assert.ok(!(await page.$('.dl-bar .dl-wait')), 'nothing running yet')
  await page.click('.seg-c[aria-label=Quality] button:has-text("High")')
  await page.waitForFunction(() => /^Save/.test(document.querySelector('.dl-bar .btn-ink')?.textContent ?? ''), null, { timeout: 30000 })
  await page.click('.dl-bar .btn-ink')
  await page.waitForFunction(() => /^Saved/.test(document.querySelector('.dl-bar .btn-ink')?.textContent ?? '') && !document.querySelector('.dl-bar .dl-wait'), null, { timeout: 240000 })
  assert.match(await page.textContent('.dl-bar'), /Saved/)
  const saved = await page.evaluate(async () => { const root = await navigator.storage.getDirectory(); const f = await (await root.getFileHandle(window.__picked[0])).getFile(); return { n: window.__picked[0], size: f.size, head: new TextDecoder('latin1').decode(new Uint8Array(await f.slice(4, 8).arrayBuffer())) } })
  assert.equal(saved.n, '' + 'hyg-media-4k.mp4'); assert.ok(saved.size > 10000, `file written (${saved.size})`); assert.equal(saved.head, 'ftyp')
  await page.close()
}

assert.deepEqual(problems, [], 'no console errors or CSP violations')
const bad = reqs.filter((r) => r.method() !== 'GET' || !r.url().startsWith(BASE) && !r.url().startsWith('blob:') && !r.url().startsWith('data:'))
assert.deepEqual(bad.map((r) => r.method() + ' ' + r.url()), [], 'only same-origin GETs')
console.log(which, 'ok')
await browser.close(); server.close()
