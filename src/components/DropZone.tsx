import { useRef, useState } from 'react'

export function DropZone({ accept, onFiles, label }: { accept: string; onFiles: (f: File[]) => void; label: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <div
      className={`drop${over ? ' over' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.current?.click())}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onFiles([...e.dataTransfer.files]) }}
    >
      <strong>{label}</strong>
      <span className="muted">Drop files here or click to choose. Many at once is fine.</span>
      <input ref={input} className="sr-only" type="file" multiple accept={accept} tabIndex={-1}
        onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
    </div>
  )
}
