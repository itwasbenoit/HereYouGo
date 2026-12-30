// Markdown and text files in, PDF out: real text in the file, the settings change the result, a mixed drop asks what first.
//   PLAYWRIGHT=/path/to/node_modules/ node e2e/text.mjs chromium|webkit
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib'
const require = createRequire(process.env.PLAYWRIGHT ?? process.cwd() + '/')
const { chromium, webkit, firefox } = require('playwright')
const FX = process.env.FIXTURES ?? '/tmp/hyg-fixtures'
const BASE = process.env.BASE ?? 'http://localhost:4173'
mkdirSync(FX, { recursive: true })
const para = (n) => Array.from({ length: n }, (_, i) => `Paragraph ${i}. The quick brown fox jumps over the lazy dog, again and again.`).join('\n\n')
writeFileSync(`${FX}/notes.md`, `# Notes\n\nSome **bold** words, a [link](https://example.com) and \`code\`.\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n${para(60)}\n`)
writeFileSync(`${FX}/plain.txt`, 'line one\n  indented line\n\nlast line\n')
writeFileSync(`${FX}/photo.png`, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64'))
const browser = await ({ chromium, webkit, firefox }[process.argv[2] ?? 'chromium']).launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
const problems = []
page.on('pageerror', (e) => problems.push(e.message))
const ready = () => page.waitForFunction(() => { const b = document.querySelector('.dl-bar .btn-ink'); return b && !b.disabled && document.querySelector('.pg-canvas') && !document.querySelector('.text-pages.busy') }, null, { timeout: 30000 })
const save = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('.dl-bar .btn-ink')]); return [d.suggestedFilename(), readFileSync(await d.path())] }
const open = (pdf) => PDFDocument.load(pdf)
const pages = async (pdf) => (await open(pdf)).getPageCount()

// Markdown: several pages, real fonts inside, a link you can click
await page.goto(BASE + '/markdown-to-pdf/')
await page.setInputFiles('.drop-hit input[type=file]', `${FX}/notes.md`)
await ready()
let [name, pdf] = await save()
assert.equal(name, 'notes.pdf')
assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
const a4 = await pages(pdf)
assert.ok(a4 >= 2, `expected a few pages, got ${a4}`)
const first = (await open(pdf)).getPage(0).node
assert.ok(first.Annots()?.size() >= 1, 'the link is clickable')
assert.ok(first.Resources().lookup(PDFName.of('Font'), PDFDict).keys().length >= 1, 'the fonts are inside')

// a bigger text size makes more pages
await page.focus('[aria-label="Text size"]')
for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
await ready()
;[, pdf] = await save()
assert.ok((await pages(pdf)) > a4, 'a bigger size takes more pages')

// plain text keeps its lines; the name follows the file
await page.goto(BASE + '/txt-to-pdf/')
await page.setInputFiles('.drop-hit input[type=file]', `${FX}/plain.txt`)
await ready()
;[name, pdf] = await save()
assert.equal(name, 'plain.pdf')
assert.equal(await pages(pdf), 1)

// a text file dropped on the home page opens the same workbench; with a photo it asks what first
await page.goto(BASE + '/')
await page.setInputFiles('.drop-hit input[type=file]', [`${FX}/notes.md`, `${FX}/photo.png`])
await page.waitForSelector('.sort-card', { timeout: 15000 })
assert.equal(await page.locator('.sort-card').count(), 2)
await page.locator('.sort-card', { hasText: 'text file' }).click()
await page.waitForSelector('[aria-label="Text size"]')

assert.deepEqual(problems, [])
console.log('text ok', process.argv[2] ?? 'chromium')
await browser.close()
