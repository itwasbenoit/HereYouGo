import { FormatPill } from './FormatPill.tsx'

/** A small square preview. Falls back to the format name when there is no picture. */
export function Thumb({ src, format, size = 56 }: { src?: string | null; format?: string; size?: number }) {
  return (
    <span className="thumb" style={{ width: size, height: size }}>
      {src ? <img src={src} alt="" loading="lazy" /> : format ? <FormatPill format={format} size="sm" /> : null}
    </span>
  )
}
