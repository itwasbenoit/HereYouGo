// Opening and making archives. libarchive (WASM, ~1 MB) reads ZIP, RAR, 7z, TAR (+gz/bz2/xz/zst), ISO, CAB and more.
// It loads only when an archive is opened. ZIP files are made with fflate. Everything stays on this device.
import { gunzipSync, zipSync, type Zippable } from 'fflate'
import { cleanEntries, safePath, gunzippedName, MAX_BYTES, packedAlready, type Entry } from './entries.ts'
import { t } from '../../i18n/index.ts'

export interface Opened {
  entries: Entry[]
  /** true when the contents are locked behind a password */
  locked: boolean
  /** set a password and read the list again */
  unlock: (password: string) => Promise<Opened>
  /** the bytes of one file */
  read: (path: string) => Promise<Blob>
  close: () => void
}

export class ArchiveError extends Error {}

type Lib = typeof import('libarchive.js')
let lib: Promise<Lib> | undefined
function load(): Promise<Lib> {
  lib ??= import('libarchive.js').then((m) => {
    // The worker and its WASM file are bundled with the site: nothing comes from anywhere else.
    m.Archive.init({ getWorker: () => new Worker(new URL('libarchive.js/dist/worker-bundle.js', import.meta.url), { type: 'module' }) })
    return m
  })
  return lib
}

type Reader = Awaited<ReturnType<Lib['Archive']['open']>>
type Item = { path: string; file: { name: string; size: number; lastModified: number; extract: () => Promise<File> } }
const BAD = () => t("We couldn't read this file. It may be damaged, or not an archive.")
const NOPE = () => t('That password did not work.')

export async function openArchive(file: File, password?: string): Promise<Opened> {
  if (file.size > MAX_BYTES) throw new ArchiveError(t('This archive is bigger than 1.5 GB. Browsers cannot open it without running out of memory.'))
  const { Archive } = await load()
  let archive: Reader
  try { archive = await Archive.open(file) } catch { throw new ArchiveError(BAD()) }
  try {
    const locked = (await archive.hasEncryptedData()) === true
    const self = (entries: Entry[], files: Map<string, Item['file']>): Opened => ({
      entries, locked,
      unlock: async (pw) => { archive.close(); return openArchive(file, pw) },
      read: async (path) => { const f = files.get(path); if (!f) throw new ArchiveError(t('{path} is not in this archive.', { path })); return f.extract() },
      close: () => archive.close(),
    })
    if (locked && !password) return self([], new Map())
    if (password) await archive.usePassword(password)
    const list = (await archive.getFilesArray()) as Item[]
    const files = new Map<string, Item['file']>(list.map((e) => [safePath(`${e.path}${e.file.name}`), e.file]))
    const entries = cleanEntries(list.map((e) => ({ path: `${e.path}${e.file.name}`, size: e.file.size, modified: e.file.lastModified })))
    // A bare .gz is one file, not a folder of files: libarchive lists nothing for it.
    if (!entries.length && /\.gz$/i.test(file.name)) { archive.close(); return gz(file) }
    // A wrong password only shows when a file is actually opened.
    if (locked && entries.length) { try { await files.get(entries[0].path)!.extract() } catch { throw new ArchiveError(NOPE()) } }
    return self(entries, files)
  } catch (e) {
    archive.close()
    throw e instanceof ArchiveError ? e : new ArchiveError(password ? NOPE() : BAD())
  }
}

async function gz(file: File): Promise<Opened> {
  let data: Uint8Array
  try { data = gunzipSync(new Uint8Array(await file.arrayBuffer())) } catch { throw new ArchiveError(t('This .gz file is damaged.')) }
  const name = gunzippedName(file.name)
  const self: Opened = { entries: [{ path: name, size: data.length }], locked: false, unlock: async () => self, read: async () => new Blob([data as BlobPart]), close: () => {} }
  return self
}

/** ZIP from files with folder paths. Already-compressed files are stored, the rest are squeezed. */
export async function makeZip(files: { path: string; blob: Blob }[], level: 'smaller' | 'fast' = 'smaller'): Promise<Blob> {
  const total = files.reduce((n, f) => n + f.blob.size, 0)
  if (total > MAX_BYTES) throw new ArchiveError(t('These files add up to more than 1.5 GB. A browser cannot zip that much at once. Try fewer files.'))
  const seen = new Map<string, number>()
  const tree: Zippable = {}
  for (const f of files) {
    let path = f.path
    const n = (seen.get(path.toLowerCase()) ?? 0) + 1
    seen.set(path.toLowerCase(), n)
    if (n > 1) path = path.replace(/(\.[^./]+)?$/, ` (${n})$1`)
    tree[path] = [new Uint8Array(await f.blob.arrayBuffer()), { level: level === 'fast' || packedAlready(path) ? 0 : 6 }]
  }
  return new Blob([zipSync(tree) as BlobPart], { type: 'application/zip' })
}
