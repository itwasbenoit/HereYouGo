import { useRef, useState } from 'react'

/** Drag-to-reorder for a list. `move(from, to)` is called on drop. */
export function useReorder(move: (from: number, to: number) => void) {
  const from = useRef<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  return {
    over,
    item: (i: number) => ({
      draggable: true,
      onDragStart: (e: React.DragEvent) => { from.current = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)) },
      onDragOver: (e: React.DragEvent) => { if (from.current !== null) { e.preventDefault(); e.stopPropagation(); setOver(i) } },
      onDragLeave: () => setOver((o) => (o === i ? null : o)),
      onDrop: (e: React.DragEvent) => { if (from.current === null) return; e.preventDefault(); e.stopPropagation(); const f = from.current; from.current = null; setOver(null); if (f !== i) move(f, i) },
      onDragEnd: () => { from.current = null; setOver(null) },
    }),
  }
}

export const moved = <T,>(xs: T[], from: number, to: number): T[] => { const c = xs.slice(); const [x] = c.splice(from, 1); c.splice(to, 0, x); return c }
