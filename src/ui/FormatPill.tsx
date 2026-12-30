import { formatName } from '../lib/kinds.ts'
import { t } from '../i18n/index.ts'

const TONE: Record<string, string> = { jpeg: 'var(--orange)', png: 'var(--blue)', webp: 'var(--green)', heic: 'var(--purple)', avif: 'var(--pink)', gif: 'var(--teal)', bmp: 'var(--slate)', svg: 'var(--pink)', pdf: 'var(--rust)', mp4: 'var(--blue)', webm: 'var(--green)', mp3: 'var(--orange)', m4a: 'var(--purple)', wav: 'var(--slate)' }
/** 'JPG', 'jpg' and 'jpeg' are all the same format. */
const canon = (f: string) => { const k = f.toLowerCase(); return k === 'jpg' ? 'jpeg' : k }

export const formatTone = (format: string) => TONE[canon(format)] ?? 'var(--slate)'

/** The one way a file format is shown anywhere: a coloured pill with its name. */
export function FormatPill({ format, size = 'md' }: { format: string; size?: 'sm' | 'md' }) {
  const k = canon(format)
  return <span className={`fmt-pill ${size}`} style={{ background: formatTone(k) }}>{formatName(k)}</span>
}

/** "HEIC → JPG": what a file was, and what it became. */
export function FormatFlow({ from, to, size }: { from: string; to: string; size?: 'sm' | 'md' }) {
  return (
    <span className="fmt-flow">
      <FormatPill format={from} size={size} /><span className="arrow" aria-hidden="true">→</span><FormatPill format={to} size={size} />
      <span className="sr-only">{t('{from} to {to}', { from: formatName(canon(from)), to: formatName(canon(to)) })}</span>
    </span>
  )
}
