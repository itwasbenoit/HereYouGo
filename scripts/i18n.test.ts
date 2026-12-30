import { describe, expect, it } from 'vitest'
import { format } from '../src/i18n/format.ts'
import { localeFromPath, localePath, resolveLocale, stripLocale } from '../src/i18n/detect.ts'
import { matchTag, LOCALES } from '../src/i18n/locales.ts'
import { HOME_META } from '../src/i18n/meta.ts'
import { samePlaceholders, sourceKeys } from './i18n-keys.ts'

describe('format', () => {
  it('fills values', () => expect(format('Hello {name}!', { name: 'Ana' }, 'en')).toBe('Hello Ana!'))
  it('leaves text without braces alone', () => expect(format('Plain', { a: 1 }, 'en')).toBe('Plain'))
  it('plural in English', () => {
    const m = '{n, plural, one {# file} other {# files}}'
    expect(format(m, { n: 1 }, 'en')).toBe('1 file')
    expect(format(m, { n: 3 }, 'en')).toBe('3 files')
    expect(format(m, { n: 1200 }, 'en')).toBe('1,200 files')
  })
  it('plural with the categories of Russian and Polish', () => {
    const m = '{n, plural, one {# файл} few {# файла} many {# файлов} other {# файла}}'
    expect(format(m, { n: 1 }, 'ru')).toBe('1 файл')
    expect(format(m, { n: 3 }, 'ru')).toBe('3 файла')
    expect(format(m, { n: 5 }, 'ru')).toBe('5 файлов')
  })
  it('one branch for languages without plurals', () => expect(format('{n, plural, other {# 個}}', { n: 5 }, 'ja')).toBe('5 個'))
  it('values inside a plural branch', () => expect(format('{n, plural, one {# {name} photo} other {# {name} photos}}', { n: 2, name: 'HEIC' }, 'en')).toBe('2 HEIC photos'))
  it('a missing value stays visible', () => expect(format('Hi {who}', { x: 1 }, 'en')).toBe('Hi {who}'))
})

describe('which language', () => {
  it('reads the URL', () => {
    expect(localeFromPath('/es/')).toBe('es')
    expect(localeFromPath('/zh-hans/')).toBe('zh-hans')
    expect(localeFromPath('/heic-to-jpg/')).toBeUndefined()
    expect(localeFromPath('/en/')).toBeUndefined()
  })
  it('strips and builds paths', () => {
    expect(stripLocale('/es/')).toBe('/')
    expect(stripLocale('/es/merge-pdf/')).toBe('/merge-pdf/')
    expect(stripLocale('/merge-pdf/')).toBe('/merge-pdf/')
    expect(localePath('en', '/')).toBe('/')
    expect(localePath('ja', '/')).toBe('/ja/')
  })
  it('trusts the URL, then the saved choice, then the browser', () => {
    expect(resolveLocale('/fr/', 'es', ['de'])).toBe('fr')
    expect(resolveLocale('/', 'es', ['de'])).toBe('es')
    expect(resolveLocale('/', null, ['xx', 'de-AT'])).toBe('de')
    expect(resolveLocale('/', null, ['sv'])).toBe('en')
    expect(resolveLocale('/', 'klingon', [])).toBe('en')
  })
  it('maps browser tags', () => {
    expect(matchTag('pt-PT')).toBe('pt')
    expect(matchTag('zh-TW')).toBe('zh-hant')
    expect(matchTag('zh-Hant-HK')).toBe('zh-hant')
    expect(matchTag('zh-CN')).toBe('zh-hans')
    expect(matchTag('zh')).toBe('zh-hans')
    expect(matchTag('es-MX')).toBe('es')
    expect(matchTag('in')).toBe('id')
  })
})

describe('home page meta', () => {
  it('every language has its own title, description and alt', () => {
    for (const l of LOCALES) {
      const m = HOME_META[l.code]
      expect(m.title.startsWith('HereYouGo'), l.code).toBe(true)
      expect(m.description.length, l.code).toBeGreaterThan(20)
      expect(m.alt.length, l.code).toBeGreaterThan(10)
    }
  })
})

/** Names that read the same in every language. */
const SAME_EVERYWHERE = new Set(['HereYouGo', 'SVG', 'PDF'])

describe('catalogs', () => {
  const keys = sourceKeys()
  for (const l of LOCALES.filter((x) => x.code !== 'en')) {
    it(`${l.code}: only texts the app uses, with the same placeholders`, async () => {
      const catalog = ((await import(`../src/i18n/catalogs/${l.code}.ts`)) as { default: Record<string, string> }).default
      const set = new Set(keys)
      expect(Object.keys(catalog).filter((k) => !set.has(k)), 'unused keys').toEqual([])
      const wrong = Object.entries(catalog).filter(([k, v]) => !samePlaceholders(k, v)).map(([k]) => k)
      expect(wrong, 'placeholders differ').toEqual([])
      expect(Object.entries(catalog).filter(([, v]) => !v.trim()).map(([k]) => k), 'empty').toEqual([])
      expect(keys.filter((k) => !(k in catalog) && !SAME_EVERYWHERE.has(k)), 'not translated yet').toEqual([])
    })
  }
})
