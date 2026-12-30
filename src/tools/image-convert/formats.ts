// Pure data + sniffing. No DOM, so it runs in the worker, in tests and in the build plugin.

export type ImageFormat = 'jpeg' | 'png' | 'webp' | 'heic' | 'avif' | 'gif' | 'bmp' | 'svg'
/** Formats we can make. A browser canvas encodes JPG, PNG and WebP; SVG is traced from the picture (image-svg). HEIC/AVIF are decode-only on purpose. */
export type OutputFormat = 'jpeg' | 'png' | 'webp' | 'svg'

export const FORMATS: Record<ImageFormat, { label: string; mime: string; ext: string }> = {
  jpeg: { label: 'JPG', mime: 'image/jpeg', ext: 'jpg' },
  png: { label: 'PNG', mime: 'image/png', ext: 'png' },
  webp: { label: 'WebP', mime: 'image/webp', ext: 'webp' },
  heic: { label: 'HEIC', mime: 'image/heic', ext: 'heic' },
  avif: { label: 'AVIF', mime: 'image/avif', ext: 'avif' },
  gif: { label: 'GIF', mime: 'image/gif', ext: 'gif' },
  bmp: { label: 'BMP', mime: 'image/bmp', ext: 'bmp' },
  svg: { label: 'SVG', mime: 'image/svg+xml', ext: 'svg' },
}

export const OUTPUTS: OutputFormat[] = ['jpeg', 'png', 'webp', 'svg']

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'])
const AVIF_BRANDS = new Set(['avif', 'avis'])

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to))

/** Identify an image by its magic bytes. File extensions and MIME types lie (iOS often sends HEIC with no type). */
export function sniff(b: Uint8Array): ImageFormat | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === 'PNG') return 'png'
  if (b.length >= 6 && ascii(b, 0, 4) === 'GIF8') return 'gif'
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'webp'
  if (b.length >= 2 && b[0] === 0x42 && b[1] === 0x4d) return 'bmp'
  if (b.length >= 12 && ascii(b, 4, 8) === 'ftyp') {
    const brand = ascii(b, 8, 12)
    if (HEIC_BRANDS.has(brand)) return 'heic'
    if (AVIF_BRANDS.has(brand)) return 'avif'
  }
  if (looksLikeSvg(b)) return 'svg'
  return null
}

/** Skip a byte-order mark, blanks, an <?xml?> line, comments and a DOCTYPE; where the first real tag starts. */
export function svgStart(text: string): number {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0
  for (;;) {
    while (i < text.length && /\s/.test(text[i])) i++
    const rest = text.slice(i, i + 9)
    const after = (token: string, len: number) => { const k = text.indexOf(token, i); return k < 0 ? -1 : k + len }
    const end = rest.startsWith('<?') ? after('?>', 2)
      : rest.startsWith('<!--') ? after('-->', 3)
      : /^<!doctype/i.test(rest) ? doctypeEnd(text, i)
      : -1
    if (end < 0) return i
    i = end
  }
}
function doctypeEnd(text: string, from: number): number {
  const open = text.indexOf('[', from), close = text.indexOf('>', from)
  if (close < 0) return -1
  if (open < 0 || open > close) return close + 1
  const endSubset = text.indexOf(']', open)
  const gt = endSubset < 0 ? -1 : text.indexOf('>', endSubset)
  return gt < 0 ? -1 : gt + 1
}

/** SVG is text: it starts with <svg, after an optional XML line, comments and DOCTYPE. A web page that merely contains an <svg> does not count. */
export function looksLikeSvg(b: Uint8Array): boolean {
  if (b.length < 5 || (b[0] !== 0x3c && b[0] !== 0xef && b[0] !== 0x20 && b[0] !== 0x0a && b[0] !== 0x0d && b[0] !== 0x09)) return false
  const text = new TextDecoder().decode(b.subarray(0, 16384))
  return /^<svg[\s>]/i.test(text.slice(svgStart(text), svgStart(text) + 6))
}

/** photo.HEIC -> photo.jpg */
export function outputName(name: string, to: OutputFormat): string {
  const base = name.replace(/\.[^./\\]+$/, '') || 'image'
  return `${base}.${FORMATS[to].ext}`
}

/** Make names unique inside one zip: a.jpg, a (2).jpg, ... */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>()
  return names.map((n) => {
    const key = n.toLowerCase()
    const count = (seen.get(key) ?? 0) + 1
    seen.set(key, count)
    if (count === 1) return n
    const dot = n.lastIndexOf('.')
    return dot > 0 ? `${n.slice(0, dot)} (${count})${n.slice(dot)}` : `${n} (${count})`
  })
}

/** Formats we can read AND do something useful with today. The file picker offers exactly these. */
export const INPUTS: ImageFormat[] = ['heic', 'jpeg', 'png', 'webp', 'avif', 'gif', 'bmp', 'svg']

/** Video files we can turn into GIFs. Listed by type and extension: some systems give .mov or .mkv no type. */
export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-matroska']
export const VIDEO_EXTS = ['.mp4', '.m4v', '.mov', '.webm', '.mkv']
/** Sound files we can turn into another format. */
export const AUDIO_TYPES = ['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/flac']
export const AUDIO_EXTS = ['.mp3', '.m4a', '.wav', '.ogg', '.oga', '.flac']

/** Archives we can open. */
export const ARCHIVE_TYPES = ['application/zip', 'application/x-zip-compressed', 'application/vnd.rar', 'application/x-rar-compressed', 'application/x-7z-compressed', 'application/x-tar', 'application/gzip', 'application/x-bzip2', 'application/x-xz', 'application/zstd', 'application/vnd.ms-cab-compressed', 'application/x-iso9660-image']
export const TEXT_TYPES = ['text/markdown', 'text/plain']
export const TEXT_EXTS = ['.md', '.markdown', '.txt']
export const ARCHIVE_EXTS = ['.zip', '.rar', '.7z', '.tar', '.gz', '.tgz', '.bz2', '.tbz2', '.xz', '.txz', '.zst', '.cab', '.iso']

/** Value for <input accept>. HEIC is listed explicitly, by type and extension, because some systems do not know its type. */
export const acceptAttr = () =>
  [...INPUTS.flatMap((f) => [FORMATS[f].mime, `.${FORMATS[f].ext}`]), 'image/heif', '.heif', '.jpeg', 'application/pdf', '.pdf', ...VIDEO_TYPES, ...VIDEO_EXTS, ...AUDIO_TYPES, ...AUDIO_EXTS, ...ARCHIVE_TYPES, ...ARCHIVE_EXTS, ...TEXT_TYPES, ...TEXT_EXTS].join(',')

/** Same list in the shape showOpenFilePicker wants. */
export const pickerTypes = () => [{
  description: 'Photos, images, PDFs, text, videos, sound and archives',
  accept: Object.fromEntries([...INPUTS.map((f) => [FORMATS[f].mime, [`.${FORMATS[f].ext}`, ...(f === 'jpeg' ? ['.jpeg'] : []), ...(f === 'heic' ? ['.heif'] : [])]]), ['image/heif', ['.heif']], ['application/pdf', ['.pdf']], ...VIDEO_TYPES.map((t) => [t, VIDEO_EXTS]), ...AUDIO_TYPES.map((t) => [t, AUDIO_EXTS]), ...ARCHIVE_TYPES.map((t) => [t, ARCHIVE_EXTS]), ...TEXT_TYPES.map((t) => [t, TEXT_EXTS])]) as Record<string, string[]>,
}]
