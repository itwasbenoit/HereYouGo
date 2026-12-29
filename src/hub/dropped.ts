import { rememberHandle } from './handles.ts'

// Turn whatever the person dropped, pasted or picked into a flat list of files. Folders are walked.
const MAX_FILES = 500

async function walk(entry: FileSystemEntry, out: File[]): Promise<void> {
  if (out.length >= MAX_FILES) return
  if (entry.isFile) {
    const file = await new Promise<File | null>((res) => (entry as FileSystemFileEntry).file(res, () => res(null)))
    if (file && !file.name.startsWith('.')) out.push(file)
  } else if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader()
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res) => reader.readEntries(res, () => res([])))
      if (!batch.length) break
      for (const e of batch) await walk(e, out)
    }
  }
}

type WithHandle = DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> }

export async function readDropped(dt: DataTransfer): Promise<File[]> {
  // Everything that needs the live DataTransfer is gathered first: it empties once the drop event ends.
  const items = [...dt.items].filter((i) => i.kind === 'file') as WithHandle[]
  const entries = items.map((i) => i.webkitGetAsEntry?.() ?? null)
  const handles = items.map((i) => i.getAsFileSystemHandle?.().catch(() => null))
  const direct = [...dt.files]
  for (const p of handles) {
    const h = await p
    if (h?.kind === 'file') { const f = await (h as FileSystemFileHandle).getFile().catch(() => null); if (f) rememberHandle(f, h as FileSystemFileHandle) }
  }
  const out: File[] = []
  if (entries.length && entries.every(Boolean)) {
    for (const e of entries) await walk(e!, out)
    if (out.length) return out
  }
  return direct
}

export function filesFromClipboard(e: ClipboardEvent): File[] {
  return [...(e.clipboardData?.files ?? [])]
}
