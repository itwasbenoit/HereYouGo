import { zipSync } from 'fflate'
import { uniqueNames } from '../tools/image-convert/formats.ts'

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', zip: 'application/zip' }

let shareOk: boolean | undefined
/**
 * True on a phone or tablet whose browser can hand files to the system share sheet (iOS Safari, Chrome for Android).
 * There "Save" is the right word: the sheet offers Save Image / Save to Files / Messages, which a plain download does not.
 * Desktop keeps downloading.
 */
export function canShareFiles(): boolean {
  if (shareOk === undefined) {
    try { shareOk = matchMedia('(pointer: coarse)').matches && typeof navigator.share === 'function' && navigator.canShare?.({ files: [new File(['x'], 'a.txt', { type: 'text/plain' })] }) === true } catch { shareOk = false }
  }
  return shareOk
}

const asFile = (f: { name: string; blob: Blob }) => new File([f.blob], f.name, { type: f.blob.type || MIME[f.name.split('.').pop()?.toLowerCase() ?? ''] || 'application/octet-stream' })

/** Save a Blob through a temporary link. */
function linkDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Give files to the share sheet. false when it was not possible (then the caller downloads); true when shared or dismissed. */
async function shareFiles(files: { name: string; blob: Blob }[]): Promise<boolean> {
  if (!canShareFiles()) return false
  const fs = files.map(asFile)
  try { if (!navigator.canShare({ files: fs })) return false; await navigator.share({ files: fs }); return true }
  catch (e) { return (e as Error).name === 'AbortError' } // dismissing the sheet is an answer, not a failure
}

/** Save one file: the share sheet on a phone, a download elsewhere. */
export function download(blob: Blob, name: string) {
  void shareFiles([{ name, blob }]).then((done) => { if (!done) linkDownload(blob, name) })
}

/** Save several files: on a phone each one goes to the share sheet (so photos can land in Photos), elsewhere one .zip. */
export async function saveMany(files: { name: string; blob: Blob }[], zipName: string) {
  if (files.length > 1 && (await shareFiles(files))) return
  if (files.length === 1) return download(files[0].blob, files[0].name)
  linkDownload(await zipFiles(files), zipName)
}

/** Zip already-compressed files with no extra compression (level 0): fast and small enough. */
export async function zipFiles(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const names = uniqueNames(files.map((f) => f.name))
  const entries: Record<string, Uint8Array> = {}
  for (let i = 0; i < files.length; i++) entries[names[i]] = new Uint8Array(await files[i].blob.arrayBuffer())
  return new Blob([zipSync(entries, { level: 0 }) as BlobPart], { type: 'application/zip' })
}
