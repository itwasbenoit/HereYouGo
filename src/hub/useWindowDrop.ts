import { useEffect, useState } from 'react'
import { filesFromClipboard, readDropped } from './dropped.ts'

/** Drop or paste files anywhere on the page. Returns how many files are being dragged over it right now (0 = none). */
export function useWindowDrop(onFiles: (files: File[]) => void): number {
  const [dragging, setDragging] = useState(0)
  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => { if (hasFiles(e)) { depth++; setDragging(Math.max(1, e.dataTransfer?.items.length ?? 1)) } }
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault() }
    const leave = (e: DragEvent) => { if (hasFiles(e) && --depth <= 0) { depth = 0; setDragging(0) } }
    const drop = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; setDragging(0); if (e.dataTransfer) void readDropped(e.dataTransfer).then(onFiles) }
    const paste = (e: ClipboardEvent) => { const f = filesFromClipboard(e); if (f.length) { e.preventDefault(); onFiles(f) } }
    window.addEventListener('dragenter', enter); window.addEventListener('dragover', over); window.addEventListener('dragleave', leave); window.addEventListener('drop', drop); window.addEventListener('paste', paste)
    return () => { window.removeEventListener('dragenter', enter); window.removeEventListener('dragover', over); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); window.removeEventListener('paste', paste) }
  }, [onFiles])
  return dragging
}
