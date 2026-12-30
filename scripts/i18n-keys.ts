// Finds every text the app can say: the t('…') calls in the code, the tool registry and a short list of dynamic ones.
// The English text is the key. Used by `npm run i18n` (reports what each language still lacks) and by the catalog test.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DYNAMIC_KEYS } from '../src/i18n/dynamic.ts'
import { GROUPS, TOOLS } from '../src/tools/registry.ts'

const SRC = new URL('../src', import.meta.url).pathname

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) { if (name !== 'fonts' && name !== 'vendor' && name !== 'catalogs' && name !== 'i18n') walk(p, out) }
    else if (/\.tsx?$/.test(name) && !/\.test\.|\.d\.ts$/.test(name)) out.push(p)
  }
  return out
}

const CALL = /(?<![\w.$])(t|dl|i18n)\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`([^`$\\]*)`)/g
const unescape = (s: string) => s.replace(/\\(['"`\\])/g, '$1').replace(/\\n/g, '\n')

/** "Download X" is also said as "Save X" on phones. */
const save = (k: string) => k.replace(/^Download\b/, 'Save')

export function sourceKeys(): string[] {
  const keys = new Set<string>()
  for (const file of walk(SRC)) {
    if (file.endsWith('/registry.ts')) continue // its t() is a local helper; the registry is read as data below
    const text = readFileSync(file, 'utf8')
    for (const m of text.matchAll(CALL)) {
      const key = unescape(m[2] ?? m[3] ?? m[4] ?? '')
      if (!key || !/[A-Za-z]{2}/.test(key)) continue
      keys.add(key)
      if (m[1] === 'dl' || /^Download\b/.test(key) && m[1] === 't') keys.add(save(key))
    }
  }
  for (const k of DYNAMIC_KEYS) keys.add(k)
  for (const g of Object.values(GROUPS)) keys.add(g)
  for (const tool of TOOLS) {
    const pair = tool.h1.match(/^([\w.&-]+) to ([\w.&-]+)$/)
    keys.add(pair ? '{from} to {to}' : tool.h1)
    if (tool.blurb) keys.add(tool.blurb)
    if (typeof tool.list === 'string') keys.add(tool.list)
    if (tool.noun) keys.add(tool.noun)
  }
  keys.add('In your browser. Your files never leave your device: no upload, no account, no limits, no watermark.')
  return [...keys]
}

export { placeholders } from '../src/i18n/format.ts'

import { placeholders } from '../src/i18n/format.ts'

/**
 * A translation may only use the names its English text has, and (apart from plural words, where a language may drop the
 * number: "pages" -> "halaman") must use all of them.
 */
export function samePlaceholders(source: string, translation: string): boolean {
  const want = placeholders(source), got = placeholders(translation)
  if (got.some((n) => !want.includes(n))) return false
  return source.includes(', plural,') ? true : want.length === got.length
}
