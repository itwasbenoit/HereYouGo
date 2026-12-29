import { zipSync } from 'fflate'
import { uniqueNames } from '../tools/image-convert/formats.ts'

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

/** Save a Blob through a temporary link. */
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Zip already-compressed files with no extra compression (level 0): fast and small enough. */
export async function zipFiles(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const names = uniqueNames(files.map((f) => f.name))
  const entries: Record<string, Uint8Array> = {}
  for (let i = 0; i < files.length; i++) entries[names[i]] = new Uint8Array(await files[i].blob.arrayBuffer())
  return new Blob([zipSync(entries, { level: 0 }) as BlobPart], { type: 'application/zip' })
}
