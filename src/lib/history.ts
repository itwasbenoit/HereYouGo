import { t, localeTag } from '../i18n/index.ts'
// "Recent": a small list of what was converted. Records and tiny previews only, never the files themselves
// (reconverting is cheap; storing photos is not). Everything stays in this browser, on this device.
export interface HistoryRecord {
  id: string
  name: string
  outName: string
  from: string
  to: string
  inBytes: number
  outBytes: number
  width: number
  height: number
  at: number
  quality: number
  /** a ~240px JPEG, 10-20 KB, as raw bytes: Safari's private mode cannot store Blobs in IndexedDB */
  thumb?: ArrayBuffer
  /** Chromium only: a pointer to the original on disk (no copy), so "Convert again" needs no re-picking */
  handle?: FileSystemFileHandle
}

const DB = 'hereyougo'
const STORE = 'history'
export const MAX_RECORDS = 200

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' })
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open()
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode)
    const req = fn(t.objectStore(STORE))
    t.oncomplete = () => { db.close(); res(req ? (req.result as T) : undefined) }
    t.onerror = t.onabort = () => { db.close(); rej(t.error) }
  })
}

/** Newest first. Returns [] when storage is unavailable (private browsing, blocked). */
export async function listHistory(): Promise<HistoryRecord[]> {
  try {
    const all = ((await tx<HistoryRecord[]>('readonly', (s) => s.getAll())) ?? []) as HistoryRecord[]
    return all.sort((a, b) => b.at - a.at)
  } catch { return [] }
}

export async function putHistory(rec: HistoryRecord): Promise<void> {
  try {
    await tx('readwrite', (s) => { s.put(rec) })
    const all = await listHistory()
    for (const old of all.slice(MAX_RECORDS)) await removeHistory(old.id)
  } catch (e) { console.warn('history: not saved', e) /* not remembered; the conversion itself already worked */ }
}

export async function removeHistory(id: string): Promise<void> {
  try { await tx('readwrite', (s) => { s.delete(id) }) } catch { /* nothing to remove */ }
}

export async function clearHistory(): Promise<void> {
  try { await tx('readwrite', (s) => { s.clear() }) } catch { /* nothing to clear */ }
}

export const historyBytes = (recs: HistoryRecord[]) => recs.reduce((n, r) => n + (r.thumb?.byteLength ?? 0) + 400, 0)

export const thumbUrl = (r: HistoryRecord) => (r.thumb ? URL.createObjectURL(new Blob([r.thumb], { type: 'image/jpeg' })) : '')

/** "just now", "5 minutes ago", "Today", "Yesterday", "3 days ago", "12 Jun" */
export function ago(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000))
  if (s < 60) return t('Just now')
  if (s < 3600) return t('{n} min ago', { n: Math.floor(s / 60) })
  const d0 = new Date(now); d0.setHours(0, 0, 0, 0)
  const dayDiff = Math.round((d0.getTime() - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000)
  if (dayDiff <= 0) return t('Today')
  if (dayDiff === 1) return t('Yesterday')
  if (dayDiff < 7) return t('{n, plural, one {# day ago} other {# days ago}}', { n: dayDiff })
  return new Date(at).toLocaleDateString(localeTag(), { day: 'numeric', month: 'short' })
}

/** A small JPEG preview. Cheap to keep, and enough to recognise the picture. */
export async function makeThumb(blob: Blob, edge = 240): Promise<ArrayBuffer | undefined> {
  try {
    let bmp: ImageBitmap
    if (blob.type === 'image/svg+xml') { // a vector cannot be decoded off-screen: draw it through <img>
      const url = URL.createObjectURL(blob)
      try { const img = new Image(); img.src = url; await img.decode(); bmp = await createImageBitmap(img, { resizeWidth: Math.min(edge, img.naturalWidth || edge) }) } finally { URL.revokeObjectURL(url) }
    } else bmp = await createImageBitmap(blob)
    const k = Math.min(1, edge / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k))
    const c = new OffscreenCanvas(w, h)
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h)
    ctx.drawImage(bmp, 0, 0, w, h); bmp.close()
    return await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.7 })).arrayBuffer()
  } catch { return undefined }
}
