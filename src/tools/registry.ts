// The single source of truth for tools. The app, the per-tool HTML pages, the sitemap and the
// response headers (build/toolPages.ts) are all generated from this list. Pure data: no DOM, no React.
import { FORMATS, type ImageFormat, type OutputFormat } from './image-convert/formats.ts'

export type ToolGroup = 'images' | 'pdf' | 'audio-video' | 'archives' | 'ai'
export type Engine = 'image-convert'

export interface ToolDef {
  slug: string
  /** <title> and card title */
  title: string
  h1: string
  description: string
  group: ToolGroup
  /** 'soon' tools show on the home page but get no page yet */
  status: 'live' | 'soon'
  engine?: Engine
  /** needs COOP/COEP (SharedArrayBuffer, threaded WASM). Only that tool's path gets the headers. */
  isolated?: boolean
  /** image-convert presets */
  from?: ImageFormat[]
  to?: OutputFormat
  note?: string
}

export const GROUPS: Record<ToolGroup, string> = {
  images: 'Images',
  pdf: 'PDF',
  'audio-video': 'Audio & video',
  archives: 'Archives',
  ai: 'AI tools',
}

const L = (f: ImageFormat) => FORMATS[f].label

function pair(from: ImageFormat, to: OutputFormat, extra: Partial<ToolDef> = {}): ToolDef {
  const a = L(from)
  const b = L(to)
  return {
    slug: `${from === 'jpeg' ? 'jpg' : from}-to-${to === 'jpeg' ? 'jpg' : to}`,
    title: `${a} to ${b} Converter: Free, Private, No Upload`,
    h1: `${a} to ${b}`,
    description: `Convert ${a} to ${b} in your browser. Your files never leave your device: no upload, no account, no limits, no watermark.`,
    group: 'images',
    status: 'live',
    engine: 'image-convert',
    from: [from],
    to,
    ...extra,
  }
}

export const TOOLS: ToolDef[] = [
  pair('heic', 'jpeg', {
    note: 'Works for iPhone photos. Safari converts natively; other browsers load a small HEIC decoder on first use.',
  }),
  pair('heic', 'png'),
  pair('webp', 'png'),
  pair('webp', 'jpeg'),
  pair('png', 'jpeg'),
  pair('jpeg', 'png'),
  pair('png', 'webp'),
  pair('jpeg', 'webp'),
  pair('avif', 'jpeg'),
  {
    slug: 'image-converter',
    title: 'Image Converter: JPG, PNG, WebP, HEIC, AVIF. Free and Private',
    h1: 'Image converter',
    description: 'Convert HEIC, WebP, AVIF, PNG, JPG, GIF and BMP images to JPG, PNG or WebP in your browser. Nothing is uploaded.',
    group: 'images',
    status: 'live',
    engine: 'image-convert',
    from: ['heic', 'webp', 'avif', 'png', 'jpeg', 'gif', 'bmp'],
  },
  // Planned: listed on the home page, no page generated yet (docs/engine-audit-spec.md section 8).
  { slug: 'merge-pdf', title: 'Merge PDF', h1: 'Merge PDF', description: 'Combine PDF files.', group: 'pdf', status: 'soon' },
  { slug: 'compress-pdf', title: 'Compress PDF', h1: 'Compress PDF', description: 'Shrink a PDF, even to a target size.', group: 'pdf', status: 'soon' },
  { slug: 'mp4-to-mp3', title: 'MP4 to MP3', h1: 'MP4 to MP3', description: 'Extract audio from video.', group: 'audio-video', status: 'soon' },
  { slug: 'open-archive', title: 'Open ZIP, RAR, 7z', h1: 'Open ZIP, RAR, 7z', description: 'Browse and extract archives.', group: 'archives', status: 'soon' },
  { slug: 'remove-background', title: 'Remove background', h1: 'Remove background', description: 'AI cutout on your device.', group: 'ai', status: 'soon' },
]

export const liveTools = () => TOOLS.filter((t) => t.status === 'live')

export function findTool(pathname: string): ToolDef | undefined {
  const slug = pathname.replace(/^\/+|\/+$/g, '')
  return liveTools().find((t) => t.slug === slug)
}
