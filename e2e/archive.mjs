// Archives in real browsers: open, pick, take out, convert to ZIP, make a ZIP, password. Needs Playwright and zip/tar/bsdtar:
//   PLAYWRIGHT=/path/to/node_modules/ node e2e/archive.mjs chromium|webkit
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { unzipSync } from 'fflate'
const require = createRequire(process.env.PLAYWRIGHT ?? process.cwd() + '/')
const { chromium, webkit } = require('playwright')
const which = process.argv[2] ?? 'chromium'
const DIST = path.resolve('dist')
const dir = '/tmp/hyg-arc'
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir + '/d/sub', { recursive: true })
fs.writeFileSync(dir + '/d/a.txt', 'hello\n'); fs.writeFileSync(dir + '/d/b.txt', 'world\n'); fs.writeFileSync(dir + '/d/sub/c.txt', 'deep\n')
execSync(`cd ${dir} && zip -qr t.zip d && COPYFILE_DISABLE=1 tar czf t.tgz d && gzip -k d/a.txt && zip -q -P pw enc.zip d/b.txt && cp d/a.txt plain.txt`)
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
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
page.on('pageerror', (e) => problems.push(e.message)); page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
page.on('request', (r) => reqs.push(r))
const save = async (to) => { const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.dl-bar .btn-ink')]); await dl.saveAs(to); return dl.suggestedFilename() }
const listed = () => page.waitForSelector('.arc-row:not(.arc-head)', { timeout: 30000 })

// open a ZIP, take out one file
await page.goto(BASE + '/extract-zip/')
await page.setInputFiles('.drop-hit input[type=file]', dir + '/t.zip')
await listed()
assert.equal((await page.$$('.arc-row:not(.arc-head)')).length, 3)
await page.fill('.arc-find', 'c.txt')
assert.equal((await page.$$('.arc-row:not(.arc-head)')).length, 1)
await page.fill('.arc-find', '')
await page.click('.arc-head input')  // all off
await page.click('.arc-row:has-text("a.txt") input')
assert.match(await page.textContent('.dl-bar'), /1 file/)
let name = await save('/tmp/hyg-arc-out.txt')
assert.equal(name, 'a.txt'); assert.equal(fs.readFileSync('/tmp/hyg-arc-out.txt', 'utf8'), 'hello\n')

// everything as a ZIP: folders kept
await page.click('.arc-head input')
name = await save('/tmp/hyg-arc-out.zip')
assert.equal(name, 't.zip')
assert.deepEqual(Object.keys(unzipSync(fs.readFileSync('/tmp/hyg-arc-out.zip'))).sort(), ['d/a.txt', 'd/b.txt', 'd/sub/c.txt'])
await page.screenshot({ path: `/tmp/hyg-arc-${which}.png`, fullPage: true })

// TAR.GZ to ZIP (Mac junk is dropped)
await page.goto(BASE + '/tar-to-zip/')
await page.setInputFiles('.drop-hit input[type=file]', dir + '/t.tgz')
await listed()
assert.equal((await page.$$('.arc-row:not(.arc-head)')).length, 3)
name = await save('/tmp/hyg-arc-tgz.zip')
assert.equal(name, 't.zip')
assert.equal(Object.keys(unzipSync(fs.readFileSync('/tmp/hyg-arc-tgz.zip'))).length, 3)

// a bare .gz
await page.goto(BASE + '/open-archive/')
await page.setInputFiles('.drop-hit input[type=file]', dir + '/d/a.txt.gz')
await listed()
assert.equal(await page.textContent('.arc-row:not(.arc-head) .arc-name'), 'a.txt')

// password
await page.goto(BASE + '/open-archive/')
await page.setInputFiles('.drop-hit input[type=file]', dir + '/enc.zip')
await page.waitForSelector('.arc-lock')
await page.fill('.arc-lock input', 'nope'); await page.click('.arc-lock button')
await page.waitForSelector('.arc-lock .warn-note')
await page.fill('.arc-lock input', 'pw'); await page.click('.arc-lock button')
await listed()
name = await save('/tmp/hyg-arc-enc.txt')
assert.equal(fs.readFileSync('/tmp/hyg-arc-enc.txt', 'utf8'), 'world\n')

// carry on in the app: a picture from the ZIP opens in the photo workbench, the text file is not offered
execSync(`cd ${dir} && python3 -c "import zlib,struct;c=lambda t,d:struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d));open('p.png','wb').write(b'\\x89PNG\\r\\n\\x1a\\n'+c(b'IHDR',struct.pack('>IIBBBBB',8,8,8,2,0,0,0))+c(b'IDAT',zlib.compress(b'\\x00'+b'\\xff\\x00\\x00'*8)*1 if False else zlib.compress((b'\\x00'+b'\\xff\\x00\\x00'*8)*8))+c(b'IEND',b''))" && zip -q pics.zip p.png plain.txt`)
await page.goto(BASE + '/open-archive/')
await page.setInputFiles('.drop-hit input[type=file]', dir + '/pics.zip')
await listed()
assert.match(await page.textContent('.dl-bar'), /Edit or convert this file/)
await page.click('.dl-bar .btn-line')
await page.waitForSelector('.dl-bar .btn-ink:not([disabled])', { timeout: 30000 })
await page.waitForFunction(() => /Download (JPG|PNG|WebP)/.test(document.querySelector('.dl-bar .btn-ink')?.textContent ?? ''), null, { timeout: 30000 })
assert.ok(!(await page.$('.arc')), 'the archive stepped aside')
assert.match(await page.textContent('.stage-text h2'), /p\.(png|jpg)/)
// and back to the ZIP
await page.click('.crumb .link')
await listed()
assert.equal((await page.$$('.arc-row:not(.arc-head)')).length, 2)

// make a ZIP
await page.goto(BASE + '/create-zip/')
await page.setInputFiles('.drop-hit input[type=file]', [dir + '/plain.txt', dir + '/d/b.txt'])
await page.waitForSelector('.arc-row')
assert.match(await page.textContent('.dl-bar .btn-ink'), /Download ZIP/)
name = await save('/tmp/hyg-arc-made.zip')
assert.equal(name, 'hereyougo.zip')
assert.deepEqual(Object.keys(unzipSync(fs.readFileSync('/tmp/hyg-arc-made.zip'))).sort(), ['b.txt', 'plain.txt'])

assert.deepEqual(problems, [], 'no console errors or blocked requests')
const outside = reqs.map((r) => r.url()).filter((u) => !u.startsWith(BASE) && !u.startsWith('blob:'))
assert.deepEqual(outside, [], 'nothing leaves the page')
await browser.close(); server.close()
console.log('archive e2e ok', which)
