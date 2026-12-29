// App icons from one drawing (public/favicon.svg's), so the favicon, the home-screen icon and the installed-app icon match.
//   PLAYWRIGHT=/path/to/node_modules/ node scripts/make-icons.mjs
// Writes public/icons/*.png and public/favicon.ico (needs python3 + Pillow for the .ico). Needs Playwright, like the e2e scripts.
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const require = createRequire(process.env.PLAYWRIGHT ?? process.cwd() + '/')
const { chromium } = require('playwright')
const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public')
mkdirSync(path.join(pub, 'icons'), { recursive: true })

const INK = '#1d1b17', YELLOW = '#ffcf3f'
const glyph = (s, w = 2.4) => `<g transform="translate(16 16.5) scale(${s}) translate(-16 -16.5)"><path d="M16 8v11m-5-4 5 5 5-5M8 21v2.5A1.5 1.5 0 0 0 9.5 25h13a1.5 1.5 0 0 0 1.5-1.5V21" stroke="${INK}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="100%" height="100%">${body}</svg>`
const any = svg(`<rect x="1" y="1" width="30" height="30" rx="8" fill="${YELLOW}" stroke="${INK}" stroke-width="2"/>${glyph(1)}`) // the favicon, as is
const full = (s) => svg(`<rect width="32" height="32" fill="${YELLOW}"/>${glyph(s)}`) // edge to edge: the phone rounds the corners
const JOBS = [
  ['icons/icon-192.png', 192, any], ['icons/icon-512.png', 512, any],
  ['icons/apple-touch-icon.png', 180, full(1.3)],
  ['icons/maskable-512.png', 512, full(1.08)], // everything inside the middle 60%, so any mask shape keeps it
  ['icons/favicon-48.png', 48, any], ['icons/favicon-32.png', 32, any], ['icons/favicon-16.png', 16, any],
]
const browser = await chromium.launch()
for (const [file, size, body] of JOBS) {
  const p = await browser.newPage({ viewport: { width: size, height: size } })
  await p.setContent(`<style>html,body{margin:0;background:transparent}</style>${body}`)
  await p.screenshot({ path: path.join(pub, file), omitBackground: true })
  await p.close()
  console.log(file)
}
await browser.close()
try {
  execFileSync('python3', ['-c', `import sys\nfrom PIL import Image\nd=sys.argv[1]\nims=[Image.open(f'{d}/icons/favicon-{n}.png').convert('RGBA') for n in (48,32,16)]\nims[0].save(f'{d}/favicon.ico',sizes=[(48,48),(32,32),(16,16)],append_images=ims[1:])`, pub])
} catch { console.log('(favicon.ico not written: python3 with Pillow not found)') }
