// What is this file? Decided from its first bytes, never from the extension or the MIME type
// (iPhones often send HEIC with no type at all). Pure: runs in tests, in the page and in workers.
import { sniff as sniffImage, type ImageFormat } from '../tools/image-convert/formats.ts'

export type Family = 'image' | 'pdf' | 'video' | 'audio' | 'archive' | 'text' | 'unknown'
export type Kind =
  | { family: 'image'; format: ImageFormat }
  | { family: 'pdf' | 'unknown' | 'text'; format: string }
  | { family: 'video' | 'audio' | 'archive'; format: string }

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to))
const at = (b: Uint8Array, ...v: number[]) => v.every((x, i) => b[i] === x)

export function detectKind(b: Uint8Array): Kind {
  const img = sniffImage(b)
  if (img) return { family: 'image', format: img }
  if (b.length >= 5 && ascii(b, 0, 5) === '%PDF-') return { family: 'pdf', format: 'pdf' }
  if (at(b, 0x50, 0x4b, 0x03, 0x04) || at(b, 0x50, 0x4b, 0x05, 0x06)) return { family: 'archive', format: 'zip' }
  if (b.length >= 6 && ascii(b, 0, 4) === 'Rar!') return { family: 'archive', format: 'rar' }
  if (at(b, 0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c)) return { family: 'archive', format: '7z' }
  if (at(b, 0x1f, 0x8b)) return { family: 'archive', format: 'gz' }
  if (at(b, 0x42, 0x5a, 0x68)) return { family: 'archive', format: 'bz2' }
  if (at(b, 0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00)) return { family: 'archive', format: 'xz' }
  if (at(b, 0x28, 0xb5, 0x2f, 0xfd)) return { family: 'archive', format: 'zst' }
  if (b.length >= 4 && ascii(b, 0, 4) === 'MSCF') return { family: 'archive', format: 'cab' }
  if (b.length >= 262 && ascii(b, 257, 262) === 'ustar') return { family: 'archive', format: 'tar' }
  if (b.length >= 12 && ascii(b, 4, 8) === 'ftyp') {
    const brand = ascii(b, 8, 12)
    if (brand === 'qt  ') return { family: 'video', format: 'mov' }
    if (brand === 'M4A ' || brand === 'M4B ') return { family: 'audio', format: 'm4a' }
    return { family: 'video', format: 'mp4' }
  }
  if (at(b, 0x1a, 0x45, 0xdf, 0xa3)) return { family: 'video', format: 'webm' }
  if (b.length >= 3 && ascii(b, 0, 3) === 'ID3') return { family: 'audio', format: 'mp3' }
  if (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return { family: 'audio', format: 'mp3' }
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WAVE') return { family: 'audio', format: 'wav' }
  if (b.length >= 4 && ascii(b, 0, 4) === 'OggS') return { family: 'audio', format: 'ogg' }
  if (b.length >= 4 && ascii(b, 0, 4) === 'fLaC') return { family: 'audio', format: 'flac' }
  return { family: 'unknown', format: 'unknown' }
}

export const kindKey = (k: Kind) => `${k.family}:${k.format}`

const NAMES: Record<string, string> = {
  heic: 'HEIC', jpeg: 'JPG', png: 'PNG', webp: 'WebP', avif: 'AVIF', gif: 'GIF', bmp: 'BMP', pdf: 'PDF',
  mp4: 'MP4', mov: 'MOV', webm: 'WebM', mp3: 'MP3', m4a: 'M4A', wav: 'WAV', ogg: 'OGG', flac: 'FLAC',
  md: 'Markdown', txt: 'Text', zip: 'ZIP', rar: 'RAR', '7z': '7z', gz: 'GZ', bz2: 'BZ2', xz: 'XZ', zst: 'ZST', cab: 'CAB', tar: 'TAR', iso: 'ISO', unknown: 'Other',
}
export const formatName = (f: string) => NAMES[f] ?? f.toUpperCase()

/** "3 HEIC photos", "2 PNG images", "1 PDF", "2 MP4 videos" */
export function groupLabel(k: Kind, n: number): string {
  const name = formatName(k.format)
  const noun =
    k.family === 'image' ? (k.format === 'heic' || k.format === 'jpeg' ? 'photo' : 'image')
    : k.family === 'video' ? 'video' : k.family === 'audio' ? 'audio file' : k.family === 'archive' ? 'archive' : k.family === 'text' ? 'file'
    : k.family === 'unknown' ? 'file' : ''
  if (!noun) return `${n} ${name}`
  return `${n} ${name} ${n === 1 ? noun : noun + 's'}`
}

const MARKDOWN_EXT = /\.(md|markdown|mdown|mkd)$/i
const TEXT_EXT = /\.(txt|text)$/i
/**
 * Text has no signature, so for it (and only it) the name decides, and the bytes must agree: no NUL bytes, and
 * valid UTF-8 or at least mostly printable. Returns undefined for anything else.
 */
export function detectText(name: string, head: Uint8Array): Kind | undefined {
  const format = MARKDOWN_EXT.test(name) ? 'md' : TEXT_EXT.test(name) ? 'txt' : undefined
  if (!format) return undefined
  let odd = 0
  for (const x of head) { if (x === 0) return undefined; if (x < 9 || (x > 13 && x < 32)) odd++ }
  return odd > head.length / 50 ? undefined : { family: 'text', format }
}
