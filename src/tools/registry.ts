// The single source of truth for tools. The app, the per-tool HTML pages, the sitemap and the
// response headers (build/toolPages.ts) are all generated from this list. Pure data: no DOM, no React.
import { FORMATS, type ImageFormat, type OutputFormat } from './image-convert/formats.ts'
import type { Level, Target } from './media/settings.ts'

export type ToolGroup = 'images' | 'pdf' | 'audio-video' | 'archives' | 'ai'
export type PdfAction = 'merge' | 'pages' | 'split' | 'images' | 'jpg' | 'smaller'
export type Engine = 'image-convert' | 'pdf' | 'video-gif' | 'media'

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
  /** image tools: put all the pictures in ONE file (they start on the photo workbench with this format picked) */
  combine?: 'pdf' | 'gif'
  /** pdf tools: which action starts as soon as files arrive */
  action?: PdfAction
  /** media tools: what starts selected once a file arrives */
  media?: { target: Target; level?: Level }
  /** what the drop area asks for: 'video', 'sound file' */
  noun?: string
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

const PRIVATE = 'Your files never leave your device: no upload, no account, no limits, no watermark.'
function pdfTools(): ToolDef[] {
  const t = (slug: string, title: string, h1: string, description: string, action: ToolDef['action'], extra: Partial<ToolDef> = {}): ToolDef =>
    ({ slug, title, h1, description: `${description} In your browser. ${PRIVATE}`, group: 'pdf', status: 'live', engine: 'pdf', action, ...extra })
  return [
    t('merge-pdf', 'Merge PDF: Combine PDF Files. Free, Private', 'Merge PDF', 'Combine PDF files into one, in the order you want.', 'merge'),
    t('images-to-pdf', 'Images to PDF: JPG, PNG, HEIC to PDF. Private', 'Images to PDF', 'Turn photos and images into one PDF.', 'merge', { from: ['jpeg', 'png', 'webp', 'heic', 'avif', 'gif', 'bmp'], engine: 'image-convert', combine: 'pdf' }),
    t('jpg-to-pdf', 'JPG to PDF Converter: Free, Private, No Upload', 'JPG to PDF', 'Turn JPG photos into a PDF.', 'merge', { from: ['jpeg'], engine: 'image-convert', combine: 'pdf' }),
    t('png-to-pdf', 'PNG to PDF Converter: Free, Private, No Upload', 'PNG to PDF', 'Turn PNG images into a PDF.', 'merge', { from: ['png'], engine: 'image-convert', combine: 'pdf' }),
    t('compress-pdf', 'Compress PDF: Make a PDF Smaller. Free, Private', 'Compress PDF', 'Make a PDF smaller by squeezing the pictures inside it.', 'smaller'),
    t('organize-pdf', 'Reorder, Rotate and Delete PDF Pages. Private', 'Reorder PDF pages', 'See every page, then reorder, turn or delete them.', 'pages'),
    t('split-pdf', 'Split PDF: By Page Range or Every N Pages. Private', 'Split PDF', 'Cut a PDF into parts by page range.', 'split'),
    t('extract-pdf-images', 'Extract Images from PDF: Free, Private', 'Extract images from PDF', 'Save every picture inside a PDF as a file.', 'images'),
    t('pdf-to-jpg', 'PDF to JPG Converter: Free, Private, No Upload', 'PDF to JPG', 'Turn every page of a PDF into a JPG.', 'jpg'),
  ]
}

function slideshowTools(): ToolDef[] {
  const t = (slug: string, name: string, from: ToolDef['from']): ToolDef => ({
    slug, title: `${name} to GIF: Make an Animated GIF. Free, Private`, h1: `${name} to GIF`,
    description: `Put several ${name === 'Images' ? 'pictures' : `${name} files`} in one animated GIF. In your browser. ${PRIVATE}`,
    group: 'images', status: 'live', engine: 'image-convert', combine: 'gif', from,
  })
  return [t('images-to-gif', 'Images', ['jpeg', 'png', 'webp', 'heic', 'avif', 'gif', 'bmp']), t('jpg-to-gif', 'JPG', ['jpeg']), t('png-to-gif', 'PNG', ['png'])]
}

function gifTools(): ToolDef[] {
  const t = (slug: string, name: string, noun: string): ToolDef => ({
    slug, title: `${name} to GIF Converter: Free, Private, No Upload`, h1: `${name} to GIF`,
    description: `Turn ${noun} into a GIF in your browser. Choose the moment, size and quality. Your files never leave your device: no upload, no account, no limits.`,
    group: 'audio-video', status: 'live', engine: 'video-gif',
  })
  return [t('mp4-to-gif', 'MP4', 'an MP4 video'), t('mov-to-gif', 'MOV', 'a MOV video'), t('webm-to-gif', 'WebM', 'a WebM video'), t('video-to-gif', 'Video', 'any video')]
}

function mediaTools(): ToolDef[] {
  const t = (slug: string, title: string, h1: string, description: string, noun: string, media: ToolDef['media']): ToolDef =>
    ({ slug, title, h1, description: `${description} In your browser. ${PRIVATE}`, group: 'audio-video', status: 'live', engine: 'media', media, noun })
  return [
    t('compress-video', 'Compress Video: Make a Video Smaller. Free, Private', 'Compress video', 'Make a video smaller: pick the size and quality, trim it.', 'video', { target: 'mp4', level: 'balanced' }),
    t('mov-to-mp4', 'MOV to MP4 Converter: Free, Private, No Upload', 'MOV to MP4', 'Turn an iPhone MOV video into an MP4 that plays everywhere.', 'video', { target: 'mp4', level: 'keep' }),
    t('webm-to-mp4', 'WebM to MP4 Converter: Free, Private, No Upload', 'WebM to MP4', 'Turn a WebM video into an MP4 that plays everywhere.', 'video', { target: 'mp4', level: 'balanced' }),
    t('mp4-to-webm', 'MP4 to WebM Converter: Free, Private, No Upload', 'MP4 to WebM', 'Turn an MP4 video into a WebM for websites.', 'video', { target: 'webm', level: 'balanced' }),
    t('mp4-to-mp3', 'MP4 to MP3 Converter: Extract Audio. Free, Private', 'MP4 to MP3', 'Take the sound out of a video and save it as an MP3.', 'video', { target: 'mp3', level: 'balanced' }),
    t('extract-audio', 'Extract Audio from Video: Free, Private, No Upload', 'Extract audio from video', 'Save just the sound of a video as MP3, M4A or WAV.', 'video', { target: 'mp3', level: 'balanced' }),
    t('wav-to-mp3', 'WAV to MP3 Converter: Free, Private, No Upload', 'WAV to MP3', 'Turn a WAV recording into a much smaller MP3.', 'sound file', { target: 'mp3', level: 'balanced' }),
  ]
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
  ...pdfTools(),
  ...slideshowTools(),
  ...gifTools(),
  ...mediaTools(),
  // Planned: listed on the home page, no page generated yet (docs/engine-audit-spec.md section 8).
  { slug: 'open-archive', title: 'Open ZIP, RAR, 7z', h1: 'Open ZIP, RAR, 7z', description: 'Browse and extract archives.', group: 'archives', status: 'soon' },
  { slug: 'remove-background', title: 'Remove background', h1: 'Remove background', description: 'AI cutout on your device.', group: 'ai', status: 'soon' },
]

export const liveTools = () => TOOLS.filter((t) => t.status === 'live')

export function findTool(pathname: string): ToolDef | undefined {
  const slug = pathname.replace(/^\/+|\/+$/g, '')
  return liveTools().find((t) => t.slug === slug)
}
