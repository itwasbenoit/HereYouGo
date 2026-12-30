// Fetches the catalog of a language (one small chunk each) and sets the page up in it. English needs no catalog.
import { localeFromPath, localePath, resolveLocale, STORAGE_KEY } from './detect.ts'
import { setLocale } from './index.ts'
import { localeInfo, LOCALES, type LocaleCode } from './locales.ts'

const CATALOGS: Record<string, () => Promise<{ default: Record<string, string> }>> = {
  es: () => import('./catalogs/es.ts'),
  pt: () => import('./catalogs/pt.ts'),
  fr: () => import('./catalogs/fr.ts'),
  de: () => import('./catalogs/de.ts'),
  it: () => import('./catalogs/it.ts'),
  id: () => import('./catalogs/id.ts'),
  tr: () => import('./catalogs/tr.ts'),
  pl: () => import('./catalogs/pl.ts'),
  nl: () => import('./catalogs/nl.ts'),
  vi: () => import('./catalogs/vi.ts'),
  ru: () => import('./catalogs/ru.ts'),
  uk: () => import('./catalogs/uk.ts'),
  ja: () => import('./catalogs/ja.ts'),
  ko: () => import('./catalogs/ko.ts'),
  'zh-hans': () => import('./catalogs/zh-hans.ts'),
  'zh-hant': () => import('./catalogs/zh-hant.ts'),
}

/** Remember the person's choice, then go to the page in that language (the home page has one per language; tool pages stay where they are). */
export function chooseLocale(code: LocaleCode) {
  try { localStorage.setItem(STORAGE_KEY, code) } catch { /* storage blocked: the choice lasts until the page is left */ }
  const path = location.pathname
  const onHome = path === '/' || (localeFromPath(path) !== undefined && path.replace(/^\/[^/]+\/?/, '') === '')
  if (onHome) location.assign(localePath(code, '/') + location.hash)
  else location.reload()
}

export async function initLocale(): Promise<LocaleCode> {
  let saved: string | null = null
  try { saved = localStorage.getItem(STORAGE_KEY) } catch { /* storage blocked: no saved choice */ }
  let code = resolveLocale(location.pathname, saved, navigator.languages ?? [navigator.language])
  const load = CATALOGS[code]
  let catalog: Record<string, string> = {}
  if (load) catalog = (await load().catch(() => ({ default: {} }))).default
  else code = 'en'
  setLocale(code, catalog)
  document.documentElement.lang = localeInfo(code).tag
  // The English home page for someone whose language we speak: continue on their page (tool pages stay where they are).
  if (code !== 'en' && location.pathname === '/') history.replaceState(null, '', localePath(code, '/') + location.search + location.hash)
  return code
}

export const languages = LOCALES
