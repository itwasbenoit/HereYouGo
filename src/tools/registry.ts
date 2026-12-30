// The single source of truth for tools. The app, the per-tool HTML pages, the sitemap and the
// response headers (build/toolPages.ts) are all generated from this list. Pure data: no DOM, no React.
import { FORMATS, type ImageFormat, type OutputFormat } from './image-convert/formats.ts'
import { t, locale } from '../i18n/index.ts'
import { stripLocale } from '../i18n/detect.ts'
import type { Background } from './ai/settings.ts'
import type { Level, Target } from './media/settings.ts'

export type ToolGroup = 'images' | 'pdf' | 'audio-video' | 'archives' | 'ai'
export type PdfAction = 'merge' | 'pages' | 'split' | 'images' | 'jpg' | 'smaller'
export type Engine = 'image-convert' | 'pdf' | 'video-gif' | 'media' | 'archive' | 'text'

export interface ToolDef {
  slug: string
  /** <title> and card title */
  title: string
  h1: string
  description: string
  /** the first sentence of the description, the part that is specific to this tool. The page shows it (translated) above the shared privacy line. */
  blurb: string
  /** values for {placeholders} in the blurb */
  blurbVars?: Record<string, string>
  group: ToolGroup
  /** 'soon' tools show on the home page but get no page yet */
  status: 'live' | 'soon'
  engine?: Engine
  /** image-convert presets */
  from?: ImageFormat[]
  to?: OutputFormat
  note?: string
  /** image tools: put all the pictures in ONE file (they start on the photo workbench with this format picked) */
  combine?: 'pdf' | 'gif'
  /** text tools: how the file is read to begin with */
  text?: 'md' | 'txt'
  /** pdf tools: which action starts as soon as files arrive */
  action?: PdfAction
  /** media tools: what starts selected once a file arrives */
  media?: { target: Target; level?: Level }
  /** archive tools: open and take files out, open and save as ZIP, or make a ZIP from any files */
  archive?: 'extract' | 'zip' | 'create'
  /** the "All tools" list: false = not listed (a search-only variant of a listed tool), a string = the label to show there */
  list?: false | string
  /** what the drop area asks for: 'video', 'sound file' */
  noun?: string
  /** image tools: smart edits that start switched on (the photo workbench with these chosen) */
  ai?: { background?: Background; /** the Size slider starts here (2 = twice as big) */ scale?: number }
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
    blurb: 'Convert {from} to {to}.', blurbVars: { from: a, to: b },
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
function textTools(): ToolDef[] {
  const t = (slug: string, title: string, h1: string, description: string, text: 'md' | 'txt', noun: string): ToolDef =>
    ({ slug, title, h1, blurb: description, description: `${description} In your browser. ${PRIVATE}`, group: 'pdf', status: 'live', engine: 'text', text, noun })
  return [
    t('markdown-to-pdf', 'Markdown to PDF Converter: Free, Private, No Upload', 'Markdown to PDF', 'Turn a Markdown file into a clean PDF with real text.', 'md', 'Markdown file'),
    t('txt-to-pdf', 'Text to PDF Converter: Free, Private, No Upload', 'Text to PDF', 'Turn a text file into a PDF, line for line.', 'txt', 'text file'),
  ]
}
function pdfTools(): ToolDef[] {
  const t = (slug: string, title: string, h1: string, description: string, action: ToolDef['action'], extra: Partial<ToolDef> = {}): ToolDef =>
    ({ slug, title, h1, blurb: description, description: `${description} In your browser. ${PRIVATE}`, group: 'pdf', status: 'live', engine: 'pdf', action, ...extra })
  return [
    t('merge-pdf', 'Merge PDF: Combine PDF Files. Free, Private', 'Merge PDF', 'Combine PDF files into one, in the order you want.', 'merge'),
    t('images-to-pdf', 'Images to PDF: JPG, PNG, HEIC to PDF. Private', 'Images to PDF', 'Turn photos and images into one PDF.', 'merge', { from: ['jpeg', 'png', 'webp', 'heic', 'avif', 'gif', 'bmp', 'svg'], engine: 'image-convert', combine: 'pdf' }),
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
    blurb: name === 'Images' ? 'Put several pictures in one animated GIF.' : 'Put several {name} files in one animated GIF.', blurbVars: { name },
    description: `Put several ${name === 'Images' ? 'pictures' : `${name} files`} in one animated GIF. In your browser. ${PRIVATE}`,
    group: 'images', status: 'live', engine: 'image-convert', combine: 'gif', from,
  })
  return [t('images-to-gif', 'Images', ['jpeg', 'png', 'webp', 'heic', 'avif', 'gif', 'bmp']), t('jpg-to-gif', 'JPG', ['jpeg']), t('png-to-gif', 'PNG', ['png'])]
}

function gifTools(): ToolDef[] {
  const t = (slug: string, name: string, noun: string): ToolDef => ({
    slug, title: `${name} to GIF Converter: Free, Private, No Upload`, h1: `${name} to GIF`,
    blurb: 'Turn a video into a GIF. Choose the moment, size and quality.',
    description: `Turn ${noun} into a GIF in your browser. Choose the moment, size and quality. Your files never leave your device: no upload, no account, no limits.`,
    group: 'audio-video', status: 'live', engine: 'video-gif',
  })
  return [t('mp4-to-gif', 'MP4', 'an MP4 video'), t('mov-to-gif', 'MOV', 'a MOV video'), t('webm-to-gif', 'WebM', 'a WebM video'), t('video-to-gif', 'Video', 'any video')]
}

function mediaTools(): ToolDef[] {
  const t = (slug: string, title: string, h1: string, description: string, noun: string, media: ToolDef['media']): ToolDef =>
    ({ slug, title, h1, blurb: description, description: `${description} In your browser. ${PRIVATE}`, group: 'audio-video', status: 'live', engine: 'media', media, noun })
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

function archiveTools(): ToolDef[] {
  const t = (slug: string, title: string, h1: string, description: string, archive: ToolDef['archive'], noun: string): ToolDef =>
    ({ slug, title, h1, blurb: description, description: `${description} In your browser. ${PRIVATE}`, group: 'archives', status: 'live', engine: 'archive', archive, noun })
  return [
    t('open-archive', 'Open ZIP, RAR, 7z, TAR Files Online. Free, Private', 'Open ZIP, RAR, 7z and TAR', 'See inside an archive and take out the files you want.', 'extract', 'archive'),
    t('extract-zip', 'Unzip Files Online: Open a ZIP. Free, Private', 'Unzip a ZIP file', 'Open a ZIP, look inside and save the files you pick.', 'extract', 'ZIP file'),
    t('extract-rar', 'Open RAR Files Online: Extract RAR. Free, Private', 'Open a RAR file', 'Open a RAR file and save the files you pick.', 'extract', 'RAR file'),
    t('extract-7z', 'Open 7z Files Online: Extract 7z. Free, Private', 'Open a 7z file', 'Open a 7z file and save the files you pick.', 'extract', '7z file'),
    t('extract-tar-gz', 'Open TAR and TAR.GZ Files Online. Free, Private', 'Open TAR and TAR.GZ', 'Open a TAR, TGZ, GZ, BZ2 or XZ file and save what you pick.', 'extract', 'TAR or GZ file'),
    t('rar-to-zip', 'RAR to ZIP Converter: Free, Private, No Upload', 'RAR to ZIP', 'Turn a RAR file into a ZIP that opens everywhere.', 'zip', 'RAR file'),
    t('7z-to-zip', '7z to ZIP Converter: Free, Private, No Upload', '7z to ZIP', 'Turn a 7z file into a ZIP that opens everywhere.', 'zip', '7z file'),
    t('tar-to-zip', 'TAR.GZ to ZIP Converter: Free, Private', 'TAR.GZ to ZIP', 'Turn a TAR, TGZ or GZ file into a ZIP.', 'zip', 'TAR or GZ file'),
    t('create-zip', 'Create a ZIP File Online: Free, Private', 'Create a ZIP file', 'Put any files in one ZIP. Pick Smaller or Faster.', 'create', 'files'),
  ]
}

/** AI on your device: the same photo workbench with a smart edit already switched on. The model comes from our own site, once. */
function aiTools(): ToolDef[] {
  return [
    {
      slug: 'remove-background', title: 'Remove Background from Image: Free, Private', h1: 'Remove background',
      blurb: 'Cut the background out of a photo and keep the person or thing.',
      description: 'Cut the background out of a photo and keep the person or thing. In your browser. Your pictures never leave your device: no upload, no account.',
      group: 'ai', status: 'live', engine: 'image-convert', ai: { background: 'remove' }, noun: 'picture',
    },
    {
      slug: 'upscale-image', title: 'Upscale Image: Make a Picture Bigger. Free, Private', h1: 'Make a picture bigger',
      blurb: 'Make a small or blurry picture 2 or 4 times bigger and sharper.',
      description: 'Make a small or blurry picture 2 or 4 times bigger and sharper. In your browser. Your pictures never leave your device: no upload, no account.',
      group: 'ai', status: 'live', engine: 'image-convert', ai: { scale: 2 }, noun: 'picture',
    },
  ]
}

/** Tools that only exist as their own URL for search. Their job is covered by a listed tool, so "All tools" skips them. */
const UNLISTED = [
  'heic-to-png', 'webp-to-png', 'webp-to-jpg', 'png-to-jpg', 'jpg-to-png', 'png-to-webp', 'jpg-to-webp', 'avif-to-jpg', 'svg-to-jpg', 'svg-to-webp', 'png-to-svg', 'jpg-to-svg', 'webp-to-svg',
  'jpg-to-pdf', 'png-to-pdf', 'jpg-to-gif', 'png-to-gif',
  'mp4-to-gif', 'mov-to-gif', 'webm-to-gif', 'webm-to-mp4', 'mp4-to-mp3',
  'extract-zip', 'extract-rar', 'extract-7z', 'extract-tar-gz', '7z-to-zip', 'tar-to-zip',
]
/** The label "All tools" shows when it should say more than the page's h1. */
const LIST_LABEL: Record<string, string> = {
  'image-converter': 'Convert images (HEIC, WebP, PNG, JPG…)',
  'image-to-svg': 'Turn a picture into an SVG (vectorize)',
  'optimize-svg': 'Make an SVG smaller (optimize)',
  'images-to-gif': 'Images to GIF',
  'compress-video': 'Compress or trim video',
  'open-archive': 'Open ZIP, RAR, 7z and TAR',
  'rar-to-zip': 'RAR, 7z or TAR to ZIP',
  'extract-audio': 'Take the sound out of a video',
}

const EDIT_PICTURE = (slug: string, title: string, h1: string, description: string): ToolDef => ({
  slug, title, h1, blurb: description.split(' In your browser.')[0], description, group: 'images', status: 'live', engine: 'image-convert', noun: 'picture',
})

const ALL: ToolDef[] = [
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
  ...(['png', 'jpeg', 'webp'] as const).map((f) => pair(f, 'svg', {
    title: `${L(f)} to SVG Converter: Trace to Vector. Free, Private`,
    blurb: 'Turn a {from} into an SVG vector. Choose colours and detail.', blurbVars: { from: L(f) },
    description: `Turn a ${L(f)} into an SVG vector in your browser. Choose colours and detail. Nothing is uploaded.`,
    note: 'Best for logos, icons, drawings and line art. Photos become large, painted-looking SVGs.',
  })),
  {
    slug: 'image-to-svg',
    title: 'Image to SVG: Vectorize a Picture. Free, Private',
    h1: 'Image to SVG',
    blurb: 'Trace a logo, drawing or scan into a clean SVG vector. Choose colours and detail.',
    description: `Trace a logo, drawing or scan into a clean SVG vector. Choose colours and detail. Nothing is uploaded.`,
    group: 'images', status: 'live', engine: 'image-convert', from: ['png', 'jpeg', 'webp', 'heic', 'avif', 'gif', 'bmp'], to: 'svg',
    note: 'Best for logos, icons, drawings and line art. Photos become large, painted-looking SVGs.',
  },
  {
    slug: 'optimize-svg',
    title: 'Optimize SVG: Minify and Compress SVG Files. Free, Private',
    h1: 'Optimize SVG',
    blurb: 'Make an SVG file smaller without changing how it looks: minify paths, drop editor junk and scripts.',
    description: 'Make an SVG file smaller without changing how it looks: minify paths, drop editor junk and scripts. Nothing is uploaded.',
    group: 'images', status: 'live', engine: 'image-convert', from: ['svg'], to: 'svg', noun: 'SVG',
    note: 'Lossless to the eye at 3 digits. Scripts, comments and editor data are taken out.',
  },
  pair('svg', 'png', { note: 'Drawn at 1024 to 4096 px so it stays sharp, with a see-through background.' }),
  pair('svg', 'jpeg'),
  pair('svg', 'webp'),
  {
    slug: 'image-converter',
    title: 'Image Converter: JPG, PNG, WebP, HEIC, AVIF. Free and Private',
    h1: 'Image converter',
    blurb: 'Convert HEIC, WebP, AVIF, SVG, PNG, JPG, GIF and BMP images to JPG, PNG or WebP.',
    description: 'Convert HEIC, WebP, AVIF, SVG, PNG, JPG, GIF and BMP images to JPG, PNG or WebP in your browser. Nothing is uploaded.',
    group: 'images',
    status: 'live',
    engine: 'image-convert',
    from: ['heic', 'webp', 'avif', 'png', 'jpeg', 'gif', 'bmp', 'svg'],
  },
  EDIT_PICTURE('resize-image', 'Resize Image: Make a Picture Smaller. Free, Private', 'Resize image', 'Change the size of a picture, or make several the same size. In your browser. Your pictures never leave your device: no upload, no account.'),
  EDIT_PICTURE('crop-image', 'Crop Image: Cut and Turn a Picture. Free, Private', 'Crop and turn image', 'Cut a picture to the part you want, or turn it the right way up. In your browser. Your pictures never leave your device.'),
  ...pdfTools(),
  ...textTools(),
  ...slideshowTools(),
  ...gifTools(),
  ...mediaTools(),
  ...archiveTools(),
  ...aiTools(),
]

export const TOOLS: ToolDef[] = ALL.map((t) => {
  const label = LIST_LABEL[t.slug]
  return UNLISTED.includes(t.slug) ? { ...t, list: false } : label ? { ...t, list: label } : t
})

/** The name of a tool in the page's language: "HEIC to JPG" is built from its two halves, any other name is looked up whole. */
export function toolName(tool: Pick<ToolDef, 'h1'>): string {
  const m = tool.h1.match(/^([\w.&-]+) to ([\w.&-]+)$/)
  return m ? t('{from} to {to}', { from: t(m[1]), to: t(m[2]) }) : t(tool.h1)
}
export const groupName = (g: ToolGroup) => t(GROUPS[g])
/** The line under a tool's name: what it does, then what every tool promises. English keeps the full description. */
export const toolBlurb = (tool: ToolDef) => (locale() === 'en' ? tool.description : `${t(tool.blurb, tool.blurbVars)} ${t('In your browser. Your files never leave your device: no upload, no account, no limits, no watermark.')}`)

export const liveTools = () => TOOLS.filter((t) => t.status === 'live')

export function findTool(pathname: string): ToolDef | undefined {
  const slug = stripLocale(pathname).replace(/^\/+|\/+$/g, '')
  return liveTools().find((t) => t.slug === slug)
}
