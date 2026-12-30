// npm run i18n: what each language still lacks. Exits 1 if any catalog has a key the code does not use or a wrong placeholder.
import { LOCALES } from '../src/i18n/locales.ts'
import { samePlaceholders, sourceKeys } from './i18n-keys.ts'

const keys = sourceKeys()
console.log(`${keys.length} texts in the app`)
let bad = 0
for (const l of LOCALES) {
  if (l.code === 'en') continue
  const catalog = ((await import(`../src/i18n/catalogs/${l.code}.ts`)) as { default: Record<string, string> }).default
  const missing = keys.filter((k) => !(k in catalog))
  const extra = Object.keys(catalog).filter((k) => !keys.includes(k))
  const wrong = Object.entries(catalog).filter(([k, v]) => keys.includes(k) && !samePlaceholders(k, v))
  console.log(`${l.code.padEnd(8)} ${String(keys.length - missing.length).padStart(4)}/${keys.length}  missing ${missing.length}  unused ${extra.length}  bad placeholders ${wrong.length}`)
  bad += extra.length + wrong.length
}
process.exit(bad ? 1 : 0)
