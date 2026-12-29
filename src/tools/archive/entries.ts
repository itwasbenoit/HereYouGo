// What is inside an archive, as a plain list. Pure: no DOM, no WASM, so it runs in tests.
import { baseName } from '../../lib/names.ts'
import { AUDIO_EXTS, FORMATS, INPUTS, VIDEO_EXTS } from '../image-convert/formats.ts'

export interface Entry {
  /** the full path inside the archive, folders joined with "/" */
  path: string
  size: number
  modified?: number
}

/** Mac metadata that rides along in archives made on a Mac: never something a person wants. */
export const isJunk = (path: string) => /(^|\/)(__MACOSX\/|\._[^/]*$|\.DS_Store$|Thumbs\.db$)/.test(path)

/** Entry paths come from the archive, so they are not to be trusted: no "..", no drive letters, no leading slash. */
export function safePath(path: string): string {
  return path.replace(/\\/g, '/').split('/').filter((p) => p && p !== '.' && p !== '..' && !/^[a-z]:$/i.test(p)).join('/')
}

export const folderOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')
export const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/** Tidy a raw listing: safe paths, no junk, no duplicates, folders first by name. */
export function cleanEntries(raw: Entry[]): Entry[] {
  const seen = new Set<string>()
  const out: Entry[] = []
  for (const e of raw) {
    const path = safePath(e.path)
    if (!path || isJunk(path) || seen.has(path)) continue
    seen.add(path)
    out.push({ ...e, path })
  }
  return out.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }))
}

/** Case-blind "contains" filter on the whole path. */
export const matching = (entries: Entry[], q: string) => {
  const s = q.trim().toLowerCase()
  return s ? entries.filter((e) => e.path.toLowerCase().includes(s)) : entries
}

export const totalSize = (entries: Entry[]) => entries.reduce((n, e) => n + e.size, 0)

/** Archives are read whole into memory. Past this we say so instead of crashing the tab. */
export const MAX_BYTES = 1.5 * 1024 ** 3

/** Files that are already compressed: zipping them again costs time and saves nothing. */
const PACKED = /\.(jpe?g|png|gif|webp|avif|heic|mp[34]|m4[av]|mov|webm|mkv|ogg|flac|aac|zip|rar|7z|gz|bz2|xz|zst|pdf|docx|xlsx|pptx|jar|apk)$/i
export const packedAlready = (name: string) => PACKED.test(name)

/** "photos.tar.gz" -> "photos"; "backup.7z" -> "backup" */
export const archiveBase = (name: string) => baseName(name, 'archive').replace(/\.tar$/i, '') || 'archive'

/** A single-file .gz holds one file named like the archive, minus ".gz". */
export const gunzippedName = (name: string) => baseName(name, 'file')

/** What to call the zip made from an archive or a pile of files. */
export const zipName = (sources: string[]) => `${sources.length === 1 ? archiveBase(sources[0]) : 'hereyougo'}.zip`

/** Can the rest of the app work on this file (convert, edit, join)? Decided by name here; the bytes are checked once it is taken out. */
const WORKABLE = new Set([...INPUTS.map((f) => `.${FORMATS[f].ext}`), '.jpeg', '.heif', '.pdf', ...VIDEO_EXTS, ...AUDIO_EXTS])
export const canContinue = (path: string) => WORKABLE.has(path.slice(path.lastIndexOf('.')).toLowerCase())
